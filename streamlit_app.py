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
    # Measure the page itself so a shorter tab can shrink the Streamlit iframe.
    content.append("""
<script>
(() => {
    const frame = window.frameElement;
    if (!frame) return;
    const resize = () => {
        const height = Math.ceil(document.body.getBoundingClientRect().height);
        frame.style.height = height + "px";
    };
    new ResizeObserver(resize).observe(document.body);
    resize();

    // Hide the parent toolbar while the iframe's modal is handling clicks.
    const drawer = document.getElementById("evidence");
    const syncDrawer = () => frame.toggleAttribute("data-evidence-drawer-open", drawer.open);
    new MutationObserver(syncDrawer).observe(drawer, {attributeFilter: ["open"]});
    syncDrawer();
})();
</script>
""")
    # Let the dashboard use the full iframe width while retaining its panel gutters.
    html = html.replace("</head>", "<style>body .shell{max-width:none}</style></head>", 1)
    return html.replace("</body>", "\n".join(content) + "\n</body>", 1)


st.set_page_config(page_title="AI powered research analysis | Urban Company", layout="wide")
st.html("""
<style>
[data-testid="stMainBlockContainer"] {
    width: 100%;
    max-width: none;
    padding: 0;
}
[data-testid="stHeader"] {
    background: transparent;
    pointer-events: none;
}
[data-testid="stToolbar"] {
    pointer-events: auto;
}
body:has(iframe[data-evidence-drawer-open]) [data-testid="stHeader"] {
    display: none;
}
</style>
""")
st.iframe(render_dashboard(), height="content")
