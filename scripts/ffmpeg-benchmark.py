"""Measure generated, silent HEVC only, inside the verified Windows SDK runner."""

import ctypes
import hashlib
import json
import os
from pathlib import Path
import statistics
import subprocess
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from ctypes import wintypes

sdk = Path(os.environ["STILLHARBOUR_FFMPEG_SDK"])
worker = Path(os.environ["CARGO_TARGET_DIR"]) / "debug/stillharbour-media-worker.exe"
ffmpeg = sdk / "bin/ffmpeg.exe"
kernel = ctypes.WinDLL("kernel32", use_last_error=True)
psapi = ctypes.WinDLL("psapi", use_last_error=True)


class Counters(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("faults", wintypes.DWORD),
                ("peak", ctypes.c_size_t), ("remaining", ctypes.c_size_t * 7)]


def measure(command, source):
    peak = 0
    with source.open("rb") as stream, ThreadPoolExecutor(max_workers=1) as pool:
        start = time.perf_counter()
        with subprocess.Popen(command, stdin=stream, stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE, creationflags=subprocess.CREATE_NO_WINDOW) as child:
            handle = wintypes.HANDLE(child._handle)
            output = pool.submit(child.communicate, timeout=20)
            while not output.done():
                counters = Counters()
                counters.size = ctypes.sizeof(counters)
                if psapi.GetProcessMemoryInfo(handle, ctypes.byref(counters), counters.size):
                    peak = max(peak, counters.peak)
                time.sleep(0.001)
            try:
                stdout, stderr = output.result()
            except subprocess.TimeoutExpired:
                child.kill()
                raise
            elapsed = time.perf_counter() - start
            if child.returncode:
                raise RuntimeError(stderr.decode(errors="replace")[:400] or "Worker failed")
            times = [ctypes.c_ulonglong() for _ in range(4)]
            if not peak or not kernel.GetProcessTimes(handle, *(ctypes.byref(t) for t in times)):
                raise ctypes.WinError(ctypes.get_last_error())
            cpu_ms = (times[2].value + times[3].value) / 10000
            return stdout, (elapsed * 1000, cpu_ms, peak / 1048576)


def sample(label, command, source):
    results = []
    first = None
    for _ in range(5):
        output, stats = measure(command, source)
        if first is None:
            first = output
        assert output and output == first
        results.append(stats)
    elapsed, cpu, peak = zip(*results)
    print(label, dict(median_ms=round(statistics.median(elapsed), 1),
                      median_cpu_ms=round(statistics.median(cpu), 1),
                      peak_working_set_mib=round(max(peak), 1)))
    return first


def benchmark(folder):
    source = folder / "test-4k.mov"
    subprocess.run([ffmpeg, "-nostdin", "-n", "-v", "error", "-f", "lavfi",
                    "-i", "testsrc2=size=3840x2160:rate=2:duration=1", "-threads", "1",
                    "-c:v", "libkvazaar", "-kvazaar-params", "threads=1", "-tag:v", "hvc1",
                    "-bitexact", source], check=True, timeout=60)
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    print("Generated 4K SHA-256", digest)
    for edge in (256, 2048):
        frame = sample(f"Software worker {edge}", [worker, "--media-worker-file-v2", str(edge), "11"], source)
        end = 12 + int.from_bytes(frame[8:12], "little")
        report = json.loads(frame[12:end])["Ok"]
        assert (report["source_width"], report["source_height"]) == (3840, 2160)
        assert report["thumbnail_width"] == edge and report["png_bytes"] == len(frame) - end
        print("Worker input bytes", report["input_read_bytes"])

    def decode(options, filters):
        return [ffmpeg, "-nostdin", "-v", "error", "-threads", "1", *options, "-i", source,
                "-an", "-vf", filters, "-f", "hash", "-hash", "sha256", "pipe:1"]

    software = sample("Software CLI", decode(["-hwaccel", "none"], "format=yuv420p"), source)
    print("Decoded frames", software.decode().strip())
    try:
        gpu = sample("D3D11VA CLI", decode(["-hwaccel", "d3d11va", "-hwaccel_output_format", "d3d11"],
                                          "hwdownload,format=nv12,format=yuv420p"), source)
    except RuntimeError as error:
        print("Hardware comparison unavailable", error)
    else:
        assert gpu == software, "Hardware and software decoded frames differ"
        print("Hardware and software frame hashes match")
    assert hashlib.sha256(source.read_bytes()).hexdigest() == digest


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(dir=sdk.parent, prefix="benchmark-") as temp:
        benchmark(Path(temp))
