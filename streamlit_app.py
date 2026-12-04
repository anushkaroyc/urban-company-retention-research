"""Serve the Urban Company research dashboard from Streamlit."""

import json
import lzma
import re
from pathlib import Path
from functools import lru_cache

import streamlit as st

ASSETS = Path(__file__).resolve().parent / "dist"


@lru_cache(maxsize=1)
def render_dashboard() -> str:
    html = (ASSETS / "index.html").read_text(encoding="utf-8")
    html = re.sub(
        r'<link rel="stylesheet" href="([\w.-]+)">',
        lambda tag: "<style>" + (ASSETS / tag[1]).read_text(encoding="utf-8") + "</style>",
        html,
    )
    scripts = re.findall(r'<script defer src="([\w.-]+)"></script>', html)
    html = re.sub(r'  <script defer src="[\w.-]+"></script>\n', "", html)
    with lzma.open(
        ASSETS / "urban_company_secondary_research_dashboard_ready.csv.xz",
        mode="rt",
        encoding="utf-8-sig",
    ) as evidence:
        csv = evidence.read()
    # Prevent quotes from public reviews from closing the HTML script element.
    baseline = json.dumps(csv, ensure_ascii=False).replace("<", "\\u003c")
    content = [f'<script id="streamlit-baseline" type="application/json">{baseline}</script>']
    content.extend(
        f"<script>\n{(ASSETS / script).read_text(encoding='utf-8')}\n</script>"
        for script in scripts
    )
    return html.replace("</body>", "\n".join(content) + "\n</body>", 1)


st.set_page_config(page_title="AI powered research analysis | Urban Company", layout="wide")
st.iframe(render_dashboard(), height="content")
