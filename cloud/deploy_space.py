"""악보 리더기 인식 서버를 Hugging Face Space(무료 Docker)로 올립니다.
필요: 환경변수 HF_TOKEN (쓰기 권한). 선택: HF_SPACE_NAME (기본 score-reader)
GitHub Actions 출력: url, page, repo
"""
import os, re, shutil, sys, tempfile
from huggingface_hub import HfApi

token = os.environ["HF_TOKEN"].strip()
name = (os.environ.get("HF_SPACE_NAME") or "score-reader").strip()
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

api = HfApi(token=token)
user = api.whoami()["name"]
repo = f"{user}/{name}"
api.create_repo(repo, repo_type="space", space_sdk="docker", private=False, exist_ok=True)

with tempfile.TemporaryDirectory() as d:
    shutil.copy(os.path.join(root, "Dockerfile"), d)
    shutil.copy(os.path.join(root, "cloud", "README.md"), os.path.join(d, "README.md"))
    shutil.copytree(os.path.join(root, "server"), os.path.join(d, "server"))
    shutil.copytree(os.path.join(root, "score-app"), os.path.join(d, "score-app"),
                    ignore=shutil.ignore_patterns("README.md"))
    api.upload_folder(folder_path=d, repo_id=repo, repo_type="space",
                      commit_message="악보 리더기 서버 업데이트 " + os.environ.get("GITHUB_SHA", "")[:7],
                      delete_patterns=["server/**", "score-app/**"])

info = api.space_info(repo)
host = getattr(info, "host", None)
if not host:
    sub = getattr(info, "subdomain", None) or re.sub(r"[^a-z0-9]+", "-", repo.lower().replace("/", "-")).strip("-")
    host = f"https://{sub}.hf.space"
url = host.rstrip("/") + "/"
page = f"https://huggingface.co/spaces/{repo}"
print("Space:", page, "→", url)
out = os.environ.get("GITHUB_OUTPUT")
if out:
    with open(out, "a") as f:
        f.write(f"url={url}\npage={page}\nrepo={repo}\n")
