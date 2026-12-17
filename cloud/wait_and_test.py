"""올린 Space가 빌드를 마치고 켜질 때까지 기다린 뒤, 예제 PDF를 실제로 인식시켜 봅니다."""
import json, os, sys, time, urllib.request
from huggingface_hub import HfApi

repo, url, pdf = sys.argv[1], sys.argv[2].rstrip("/") + "/", sys.argv[3]
api = HfApi(token=os.environ["HF_TOKEN"].strip())
t0 = time.time()
stage = ""
while time.time() - t0 < 45 * 60:
    rt = api.get_space_runtime(repo)
    if rt.stage != stage:
        stage = rt.stage
        print(f"[{int(time.time()-t0)}s] {stage}", flush=True)
    if stage == "RUNNING":
        break
    if stage in ("BUILD_ERROR", "RUNTIME_ERROR", "CONFIG_ERROR"):
        sys.exit(f"Space 오류: {stage} — https://huggingface.co/spaces/{repo} 의 Logs를 확인하세요")
    if stage in ("SLEEPING", "PAUSED", "STOPPED"):
        api.restart_space(repo)
    time.sleep(20)
else:
    sys.exit("Space가 45분 안에 켜지지 않았습니다")

def get(path, timeout=30):
    with urllib.request.urlopen(url + path, timeout=timeout) as r:
        return r.read()

for i in range(30):
    try:
        h = json.loads(get("api/health"))
        print("health", h)
        if h.get("audiveris"):
            break
    except Exception as e:
        print("health 대기:", e)
    time.sleep(10)
else:
    sys.exit("health 확인 실패")

data = open(pdf, "rb").read()
req = urllib.request.Request(url + "api/omr", data=data, headers={"Content-Type": "application/pdf"}, method="POST")
job = json.loads(urllib.request.urlopen(req, timeout=60).read())
print("job", job)
for i in range(120):
    time.sleep(3)
    s = json.loads(get("api/omr/" + job["id"]))
    if s["status"] == "error":
        sys.exit("인식 실패: " + s.get("message", ""))
    if s["status"] == "done":
        n = len(get("api/omr/" + job["id"] + "/result"))
        print(f"인식 성공: {s['elapsed']}초, {n} bytes")
        if n < 500:
            sys.exit("결과가 너무 작습니다")
        break
else:
    sys.exit("시간 초과")
# 휴대폰 앱(https://localhost)에서 접근할 수 있는지 (CORS)
req = urllib.request.Request(url + "api/health", headers={"Origin": "https://localhost"})
with urllib.request.urlopen(req, timeout=30) as r:
    print("CORS:", r.headers.get("Access-Control-Allow-Origin"))
