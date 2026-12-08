import hmac
import os
import re
import subprocess
import tempfile
import threading
import time
from pathlib import Path

import cv2
import uvicorn
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, StreamingResponse

AGENT_TOKEN = os.environ.get("AGENT_TOKEN", "12345")

QUARTUS = os.environ.get("QUARTUS_PGM", r"D:\quartus\bin64\quartus_pgm.exe")
CABLE = os.environ.get("CABLE", "")
PORT = int(os.environ.get("AGENT_PORT", "9000"))
CAMERA_INDEX = int(os.environ.get("CAMERA_INDEX", "0"))  # 0 — встроенная, 1 — внешняя USB
MAX_SIZE = 50 * 1024 * 1024
TIMEOUT = 120

app = FastAPI()
lock = threading.Lock()
status_lock = threading.Lock()
flash_status_id: int | None = None
flash_error: str | None = None

proc = None               # идущая прошивка (Popen), нужна для /abort
abort_requested = False   # abort запрошен для текущей прошивки

HTML = Path(__file__).parent / "index.html"
class CameraStream:
    """Фоновый захват кадров с камеры, чтобы не блокировать сервер и поддерживать несколько зрителей."""

    def __init__(self, src: int = 0):
        self.src = src
        self.cap = None
        self.frame: bytes | None = None
        self.lock = threading.Lock()
        self.running = False
        self.thread: threading.Thread | None = None

    def start(self):
        if self.running:
            return
        self.cap = cv2.VideoCapture(self.src)
        if not self.cap.isOpened():
            return
        self.running = True
        self.thread = threading.Thread(target=self._update, daemon=True)
        self.thread.start()

    def _update(self):
        while self.running and self.cap is not None:
            ok, img = self.cap.read()
            if ok:
                ret, buf = cv2.imencode(".jpg", img, [int(cv2.IMWRITE_JPEG_QUALITY), 80])
                if ret:
                    with self.lock:
                        self.frame = buf.tobytes()
            time.sleep(0.03)  # ~30 кадров в секунду

    def get_frame(self) -> bytes | None:
        with self.lock:
            return self.frame

    def stop(self):
        self.running = False
        if self.cap is not None:
            self.cap.release()


camera = CameraStream(CAMERA_INDEX)


@app.on_event("startup")
def on_startup():
    camera.start()


@app.on_event("shutdown")
def on_shutdown():
    camera.stop()


def reply(status, ok, output, **extra):
    return JSONResponse(status_code=status, content={"ok": ok, "output": output, **extra})


def require_token(authorization: str | None = Header(None)):
    expected = f"Bearer {AGENT_TOKEN}"
    if not AGENT_TOKEN or not authorization or not hmac.compare_digest(authorization.encode(), expected.encode()):
        raise HTTPException(401, "Неверный токен")


def run(args):
    try:
        r = subprocess.run([QUARTUS, *args], capture_output=True, text=True,
                           encoding="utf-8", errors="replace", timeout=TIMEOUT)
        return r.returncode, r.stdout + r.stderr
    except subprocess.TimeoutExpired:
        return -1, "Превышено время ожидания quartus_pgm"
    except Exception as e:
        return -1, str(e)


def run_flash(args, workdir):
    global proc, abort_requested
    abort_requested = False
    log_path = Path(workdir) / "out.log"
    timed_out = False
    with open(log_path, "wb") as log_file:
        try:
            p = subprocess.Popen([QUARTUS, *args], stdout=log_file, stderr=subprocess.STDOUT)
        except Exception as e:
            return -1, str(e), False
        proc = p
        try:
            p.wait(timeout=TIMEOUT)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait()
            timed_out = True
        finally:
            proc = None
    out = log_path.read_text(encoding="utf-8", errors="replace")
    if timed_out:
        out += "\nПревышено время ожидания quartus_pgm"
    return p.returncode, out, abort_requested and p.returncode != 0


def get_cables():
    _, out = run(["-l"])
    return re.findall(r"^\s*\d+\)\s+(.+?)\s*$", out, flags=re.M), out


def flash_file(file: UploadFile, board_id: str = ""):
    name = os.path.basename(file.filename or "")
    if not name.lower().endswith(".sof"):
        return reply(400, False, "Нужен файл .sof")
    data = file.file.read(MAX_SIZE + 1)
    if not data:
        return reply(400, False, "Пустой файл")
    if len(data) > MAX_SIZE:
        return reply(413, False, "Файл слишком большой")

    global flash_status_id, flash_error
    with status_lock:
        if not lock.acquire(blocking=False):
            return reply(409, False, "Плата занята, попробуйте через несколько секунд")
        flash_status_id = 1
        flash_error = None

    status_id = 3
    error_message = "Не удалось завершить прошивку"
    try:
        cable = CABLE
        if not cable:
            cables, out = get_cables()
            if not cables:
                error_message = "Программатор не найден\n\n" + out
                return reply(503, False, error_message)
            cable = cables[0]
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "design.sof"
            path.write_bytes(data)
            t0 = time.time()
            code, out, aborted = run_flash(["-c", cable, "-m", "JTAG", "-o", f"p;{path}"], d)
            seconds = round(time.time() - t0, 1)

        if aborted:
            error_message = "Прошивка прервана"
            return reply(200, False, out, aborted=True, board_id=board_id, filename=name, seconds=seconds)

        ok = code == 0
        status_id = 2 if ok else 3
        error_message = None if ok else (out.strip() or "Ошибка quartus_pgm")
        return reply(200 if ok else 500, ok, out, board_id=board_id, filename=name, seconds=seconds)
    finally:
        with status_lock:
            flash_status_id = status_id
            flash_error = error_message
            lock.release()


def mjpeg_generator():
    while True:
        frame = camera.get_frame()
        if frame is not None:
            yield (
                b"\r\n--frame\r\n"
                b"Content-Type: image/jpeg\r\n"
                b"Content-Length: " + str(len(frame)).encode() + b"\r\n\r\n" +
                frame + b"\r\n"
            )
        time.sleep(0.03)



@app.get("/video")           #, dependencies=[Depends(require_token)]
def video_feed():
    if not camera.running:
        raise HTTPException(503, "Камера недоступна")
    return StreamingResponse(
        mjpeg_generator(),
        media_type="multipart/x-mixed-replace; boundary=frame",
    )


@app.get("/stream", response_class=HTMLResponse)
def stream_page():
    return """
    <html>
        <body style="background:#111; color:#fff; font-family:sans-serif; text-align:center;">
            <h2>Трансляция стенда ПЛИС</h2>
            <img src="/video" style="max-width:90%; border:2px solid #444;" />
        </body>
    </html>
    """


@app.get("/status", dependencies=[Depends(require_token)])
def status():
    with status_lock:
        return {
            "busy": lock.locked(),
            "status_id": flash_status_id,
            "error_message": flash_error,
            "camera_ok": camera.running,
        }


@app.get("/check", dependencies=[Depends(require_token)])
def check():
    cables, out = get_cables()
    return {"ok": True, "cables": cables, "camera_ok": camera.running, "output": out}


@app.post("/upload", dependencies=[Depends(require_token)])
def upload(file: UploadFile = File(...), board_id: str = Form("")):
    return flash_file(file, board_id)


@app.post("/abort", dependencies=[Depends(require_token)])
def abort():
    global abort_requested
    p = proc
    if p is None or p.poll() is not None:
        return reply(409, False, "Прошивка не идёт")
    abort_requested = True
    p.terminate()
    return {"ok": True}

@app.get("/")
def index():
    return FileResponse(HTML)


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=PORT)
