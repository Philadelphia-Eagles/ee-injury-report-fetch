"""
Scrapes the Eagles injury report page and writes data/injury-data.json in the
schema prod.html expects. This mirrors scrapeContainer() in
eagles-injury-report-facelift.user.js so a single source of truth drives both
the live userscript and the CMS page's fetched data.

The site's own week dropdown (".d3-o-dropdown") lets a visitor jump to any
past or future week at /team/injury-report/week/<REG|PRE|HOF>-<N>, and each
one is a full server-rendered page with its own practice-day columns (e.g.
Wed/Thu/Fri most weeks, but Mon/Tue/Wed around a Thursday game) - there's no
JSON API to read instead. So this scrapes every week once and caches it;
only the currently-selected week is re-scraped on every run, since it's the
only one still changing. Output schema:
    {"current": "REG-13", "weeks": {"REG-13": {"label", "teams": [...]}, ...}}
"""
import json
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import requests
from bs4 import BeautifulSoup

BASE_URL = "https://www.philadelphiaeagles.com"
INDEX_PATH = "/team/injury-report/"
SCHEDULE_PATH = "/schedule/"
OUT_PATH = Path(__file__).parent / "data" / "injury-data.json"
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; ee-injury-report-fetch/1.0)"}
REQUEST_DELAY_SECONDS = 0.5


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


def fetch_soup(path):
    resp = requests.get(BASE_URL + path, headers=HEADERS, timeout=20)
    if not resp.ok:
        print(
            f"GET {path} -> {resp.status_code}\n{resp.text[:500]}",
            file=sys.stderr,
        )
    resp.raise_for_status()
    return BeautifulSoup(resp.text, "html.parser")


def discover_weeks(soup):
    """Returns (weeks, current_id) from the page's own week dropdown.
    weeks is a list of {"id", "label", "path"}; current_id is whichever
    option carries the `selected` attribute on this particular page.
    """
    select = soup.select_one(".d3-o-dropdown")
    weeks = []
    current_id = None
    if not select:
        return weeks, current_id
    for opt in select.select("option"):
        value = opt.get("value") or ""
        m = re.search(r"/week/([A-Za-z]+-\d+)", value)
        if not m:
            continue
        week_id = m.group(1).upper()
        weeks.append({"id": week_id, "label": text(opt), "path": value})
        if opt.has_attr("selected"):
            current_id = week_id
    return weeks, current_id


def scrape_container(container):
    club_name = text(container.select_one(".nfl-o-injury-report__club-name"))
    logo_img = container.select_one(".nfl-o-injury-report__club-logo img")
    logo_src = force_png_logo(
        (logo_img.get("data-src") or logo_img.get("src")) if logo_img else ""
    )

    header_cells = container.select("thead th")
    practice_days = [text(th) for th in header_cells[3:6]] or ["Day1", "Day2", "Day3"]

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
                "practice": [text(tds[3]), text(tds[4]), text(tds[5])],
                "status": text(tds[6]),
            }
        )

    return {"club": club_name, "logo": logo_src, "practiceDays": practice_days, "players": players}


def parse_gametime(raw):
    """"09/13/2026 16:25:00 -04:00" -> an aware datetime, or None - the
    schedule page's own format, kept as a Python datetime so callers can
    compare it to "now" without re-parsing a non-ISO string themselves."""
    try:
        return datetime.strptime(raw, "%m/%d/%Y %H:%M:%S %z")
    except (TypeError, ValueError):
        return None


def scrape_schedule(soup):
    """Returns {week_id: {"opponent", "logo", "gameTime"}} from the schedule
    page's matchup cards, so a week's opponent (and kickoff time) is known
    even before that team has posted its own injury report (and so has no
    container on INDEX_PATH yet). Each card's own wrapper id (e.g.
    "colts-at-eagles-2026-reg-14") carries the season type and week number in
    the same "REG-14" / "PRE-1" form discover_weeks() uses, which is sturdier
    than the card's visible "WEEK N" text - that text is blank for
    not-yet-played games. gameTime is written as ISO 8601 (UTC) so prod.html
    can hand it straight to `new Date()` without parsing this page's own
    locale-ish format itself.
    """
    schedule = {}
    for card in soup.select(".nfl-o-matchup-cards"):
        wrapper = card.find_parent(attrs={"id": True})
        if not wrapper:
            continue
        m = re.search(r"-(reg|pre|hof)-(\d+)$", wrapper["id"])
        if not m:
            continue
        week_id = f"{m.group(1).upper()}-{m.group(2)}"
        logo_img = card.select_one(".nfl-o-matchup-cards__team-logo img")
        game_time = parse_gametime(card.get("data-gametime"))
        schedule[week_id] = {
            "opponent": text(card.select_one(".nfl-o-matchup-cards__team-full-name")),
            "logo": force_png_logo(
                (logo_img.get("data-src") or logo_img.get("src")) if logo_img else ""
            ),
            "gameTime": game_time.astimezone(timezone.utc).isoformat() if game_time else None,
        }
    return schedule


def scrape_teams(soup):
    containers = soup.select(".nfl-o-injury-report__container")
    teams = [scrape_container(c) for c in containers]
    return [t for t in teams if t["players"]]


def main():
    index_soup = fetch_soup(INDEX_PATH)
    weeks, current_id = discover_weeks(index_soup)
    if not current_id:
        print(
            "Could not determine the currently selected week. "
            f"Dropdown present: {bool(index_soup.select_one('.d3-o-dropdown'))}, "
            f"page title: {text(index_soup.select_one('title'))!r}",
            file=sys.stderr,
        )
        sys.exit(1)

    cache = {"current": None, "weeks": {}}
    if OUT_PATH.exists():
        try:
            loaded = json.loads(OUT_PATH.read_text())
            if isinstance(loaded, dict) and isinstance(loaded.get("weeks"), dict):
                cache = loaded
        except (json.JSONDecodeError, OSError):
            pass  # starting fresh (e.g. the old flat-array schema, or a corrupt file)

    current_label = next((w["label"] for w in weeks if w["id"] == current_id), current_id)
    current_teams = scrape_teams(index_soup)
    if not current_teams:
        containers = index_soup.select(".nfl-o-injury-report__container")
        print(
            "No injury report containers found for the current week. "
            f"Raw containers on page: {len(containers)}, "
            f"page title: {text(index_soup.select_one('title'))!r}",
            file=sys.stderr,
        )
        sys.exit(1)
    cache["current"] = current_id
    cache["weeks"][current_id] = {"label": current_label, "teams": current_teams}
    print(f"Scraped current week {current_id}: {len(current_teams)} team(s), "
          f"{sum(len(t['players']) for t in current_teams)} player(s)")

    # Schedule is re-scraped fresh every run, same as the current week - it's
    # one extra request, and it's the only way prod.html can name/show the
    # opponent before that team has posted its own report.
    try:
        cache["schedule"] = scrape_schedule(fetch_soup(SCHEDULE_PATH))
    except requests.RequestException as e:
        print(f"Skipping schedule refresh: {e}", file=sys.stderr)

    # A week's report stops changing only once its game has been played, so
    # it's only safe to cache-and-never-touch-again after that kickoff time
    # has passed. The site's own "current" selection can lag the calendar by
    # a few days (e.g. it kept pointing at last week deep into the next
    # week's practice reports), so without this an upcoming week scraped
    # early via backfill - before the site flips "current" over to it - would
    # get permanently cached from that single early snapshot and never
    # updated again as the week's practice reports kept coming in.
    now = datetime.now(timezone.utc)
    def already_played(week_id):
        game_time = cache.get("schedule", {}).get(week_id, {}).get("gameTime")
        parsed = datetime.fromisoformat(game_time) if game_time else None
        return parsed is not None and parsed < now

    for week in weeks:
        if week["id"] == current_id:
            continue
        if week["id"] in cache["weeks"] and already_played(week["id"]):
            continue
        time.sleep(REQUEST_DELAY_SECONDS)
        try:
            week_soup = fetch_soup(week["path"])
        except requests.RequestException as e:
            print(f"Skipping {week['id']}: {e}", file=sys.stderr)
            continue
        week_teams = scrape_teams(week_soup)
        cache["weeks"][week["id"]] = {"label": week["label"], "teams": week_teams}
        print(f"Backfilled {week['id']}: {len(week_teams)} team(s), "
              f"{sum(len(t['players']) for t in week_teams)} player(s)")

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(cache, separators=(",", ":")))
    print(f"Wrote {len(cache['weeks'])} week(s) -> {OUT_PATH}")


if __name__ == "__main__":
    main()
