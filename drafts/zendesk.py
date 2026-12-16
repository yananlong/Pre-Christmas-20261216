"""Minimal Zendesk client: file a ticket when a user struggles on a page."""
import base64, json, os, sys, urllib.request, urllib.error

def load_env(path=".env"):
    for line in open(path):
        k, _, v = line.strip().partition("=")
        if k and not k.startswith("#"):
            os.environ.setdefault(k, v)

def _auth():
    email = os.environ["ZENDESK_EMAIL"]
    token = os.environ.get("ZENDESK_API_TOKEN")
    raw = f"{email}/token:{token}" if token else f"{email}:{os.environ['ZENDESK_PASSWORD']}"
    return "Basic " + base64.b64encode(raw.encode()).decode()

def zendesk(method, path, body=None):
    url = f"https://{os.environ['ZENDESK_SUBDOMAIN']}.zendesk.com/api/v2{path}"
    req = urllib.request.Request(
        url, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Authorization": _auth(), "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(f"Zendesk {e.code}: {e.read().decode()[:300]}")

def create_friction_ticket(page, step, summary, details=""):
    """File a ticket describing where a user struggled (e.g. booking form, checkout)."""
    return zendesk("POST", "/tickets.json", {"ticket": {
        "subject": f"[Friction] {page} – {step}",
        "comment": {"body": f"{summary}\n\n{details}".strip()},
        "tags": ["accessibility", "friction", "auto-detected"],
        "priority": "normal",
    }})["ticket"]

if __name__ == "__main__":
    load_env()
    me = zendesk("GET", "/users/me.json")["user"]
    if me["role"] == "end-user" and me["name"] == "Anonymous user":
        sys.exit("Not authenticated: password auth is likely disabled. Set ZENDESK_API_TOKEN in .env.")
    print("Authenticated as:", me["email"])
    if "--create" in sys.argv:
        t = create_friction_ticket("Flight check-in", "Passport field",
                                   "User dwelled 12s and re-entered the passport number 3 times.")
        print("Created ticket", t["id"])
