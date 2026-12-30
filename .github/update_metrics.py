"""Refresh public counts independently, keeping the last complete snapshot on errors."""
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen


def read(url, headers=None, body=None):
    with urlopen(Request(url, data=body, headers=headers or {}), timeout=20) as response:
        return response.read().decode(response.headers.get_content_charset() or "utf-8", errors="replace")


def citations():
    page = read("https://scholar.google.com/citations?user=atD1_iMAAAAJ&hl=en")
    match = re.search(r'>Citations</a></td><td class="gsc_rsb_std">([0-9,]+)</td>', page)
    if not match or 'id="gsc_prf_in">Yang Liu<' not in page:
        raise ValueError("Scholar profile or citation count unavailable")
    return {"value": int(match[1].replace(",", ""))}


def stars():
    query = """
    {
      user(login: "DekuLiuTesla") {
        pinnedItems(first: 6, types: [REPOSITORY]) {
          nodes { ... on Repository { nameWithOwner stargazerCount } }
        }
      }
    }
    """
    headers = {"Authorization": "Bearer " + os.environ["GITHUB_TOKEN"],
               "Content-Type": "application/json"}
    result = json.loads(read("https://api.github.com/graphql", headers,
                             json.dumps({"query": query}).encode()))
    if result.get("errors"):
        raise ValueError("Incomplete GitHub response")
    nodes = result["data"]["user"]["pinnedItems"]["nodes"]
    counts = {node["nameWithOwner"]: node["stargazerCount"] for node in nodes}
    return {"value": sum(counts.values()), "repos": sorted(counts)}


if __name__ == "__main__":
    path = Path("metrics.json")
    data = json.loads(path.read_text())
    for metric in [citations, stars]:
        try:
            snapshot = metric()
            if snapshot["value"] < 0 or (metric is citations and not snapshot["value"]):
                raise ValueError("Unexpected empty count")
            data[metric.__name__] = {**snapshot, "date": datetime.now(timezone.utc).date().isoformat()}
        except Exception as error:
            print(f"::warning::Keeping previous {metric.__name__} count ({error})")
    path.write_text(json.dumps(data, indent=2) + "\n")
