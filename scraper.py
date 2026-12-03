"""
Scrapes the Eagles injury report page and writes data/injury-data.json in the
schema prod.html expects. This mirrors scrapeContainer() in
eagles-injury-report-facelift.user.js so a single source of truth drives both
the live userscript and the CMS page's fetched data.
"""
import json
import re
import sys
from pathlib import Path

import requests
from bs4 import BeautifulSoup

URL = "https://www.philadelphiaeagles.com/team/injury-report/"
OUT_PATH = Path(__file__).parent / "data" / "injury-data.json"
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; ee-injury-report-fetch/1.0)"}


def force_crisp_headshot(src):
    # The raw HTML's data-src is the site's own blur-up lazy-load placeholder
    # (Cloudinary transform literally named "t_lazy"), swapped for the real
    # photo only by the live page's own JS. We never run that JS, so rewrite
    # the transform segment ourselves to a normal, non-blurred square crop.
    if not src:
        return src
    return re.sub(r"/upload/.*?/f_auto/", "/upload/c_fill,g_face,h_200,w_200/f_auto/", src)


def force_png_logo(src):
    if not src:
        return src
    return src + ".png" if re.search(r"/clubs/logos/[A-Z]{2,3}$", src) else src


def text(el):
    return el.get_text(strip=True) if el else ""


def scrape_container(container):
    club_name = text(container.select_one(".nfl-o-injury-report__club-name"))
    logo_img = container.select_one(".nfl-o-injury-report__club-logo img")
    logo_src = force_png_logo(
        (logo_img.get("data-src") or logo_img.get("src")) if logo_img else ""
    )

    players = []
    for row in container.select("tbody tr"):
        tds = row.find_all("td")
        if len(tds) < 7:
            continue
        name_link = row.select_one(".d3-o-player-roster__player-name a")
        name_span = row.select_one(".d3-o-player-roster__player-name")
        img = row.select_one('img[alt$="headshot"]')
        players.append(
            {
                "name": text(name_link) if name_link else text(name_span) or "?",
                "href": name_link.get("href") if name_link else "",
                "img": force_crisp_headshot(
                    (img.get("data-src") or img.get("src")) if img else ""
                ),
                "position": text(tds[1]),
                "injury": text(tds[2]),
                "wed": text(tds[3]),
                "thu": text(tds[4]),
                "fri": text(tds[5]),
                "status": text(tds[6]),
            }
        )

    return {"club": club_name, "logo": logo_src, "players": players}


def main():
    resp = requests.get(URL, headers=HEADERS, timeout=20)
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")

    containers = soup.select(".nfl-o-injury-report__container")
    if not containers:
        print("No injury report containers found on the page.", file=sys.stderr)
        sys.exit(1)

    teams = [scrape_container(c) for c in containers]
    teams = [t for t in teams if t["players"]]

    if not teams:
        print("Found containers but no player rows; aborting without writing.", file=sys.stderr)
        sys.exit(1)

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(teams, separators=(",", ":")))
    print(f"Wrote {len(teams)} team(s), "
          f"{sum(len(t['players']) for t in teams)} player(s) -> {OUT_PATH}")


if __name__ == "__main__":
    main()
