import json, re, urllib.request, base64, sys

ua = {'User-Agent': 'Mozilla/5.0'}

def force_png_logo(url):
    m = re.search(r'/clubs/logos/([A-Z]{2,3})$', url)
    return url + '.png' if m else url

def fetch_data_uri(url):
    req = urllib.request.Request(url, headers=ua)
    resp = urllib.request.urlopen(req, timeout=10)
    b = resp.read()
    ctype = resp.headers.get('Content-Type', 'image/png')
    return f'data:{ctype};base64,' + base64.b64encode(b).decode()

if __name__ == '__main__':
    path = sys.argv[1] if len(sys.argv) > 1 else 'injury_data_embedded.json'
    data = json.load(open(path))
    for team in data:
        png_url = force_png_logo(team['logo'])
        team['logo'] = png_url
        team['logo_data'] = fetch_data_uri(png_url)
        print(team['club'], '->', png_url, len(team['logo_data']), 'chars')
    json.dump(data, open(path, 'w'))
