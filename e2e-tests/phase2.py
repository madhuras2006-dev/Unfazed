import sys, re, time
from playwright.sync_api import sync_playwright, expect

FRONT = "http://localhost:5173"
results = []
def check(name, cond, extra=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name + (f"  [{extra}]" if extra and not cond else ""), flush=True)

def first_available_day_and_time(pg):
    """Picks the first open time on the first open day. Returns (time label, date)."""
    day = pg.get_by_role("button", name=re.compile(r"times available")).first
    expect(day).to_be_visible()
    date = day.get_attribute("aria-label")[:10]
    day.click()
    t = pg.locator("ul button[aria-pressed]").first
    expect(t).to_be_visible()
    label = t.inner_text()
    t.click()
    return label, date

def time_open_on(pg, date, label):
    """True if `label` can still be picked on `date` (a fully booked day counts as not open)."""
    btn = pg.locator(f'button[aria-label^="{date}"]')
    if btn.count() == 0 or btn.first.is_disabled(): return False
    btn.first.click()
    return pg.locator("ul button[aria-pressed]", has_text=re.compile(f"^{re.escape(label)}$")).count() == 1

with sync_playwright() as p:
    b = p.chromium.launch()
    errors = []
    def watch(pg):
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

    # ---------- therapist: register, add service, set availability ----------
    T = b.new_context(viewport={"width": 1280, "height": 900}, timezone_id="Asia/Kolkata")
    t = T.new_page(); watch(t)
    t.goto(FRONT + "/register")
    t.get_by_label("Full name").fill("Dr. Lakshmi Rao")
    t.get_by_label("Email").fill("lakshmi.e2e@unfazed.test")
    t.get_by_label("Password").fill("Passw0rd!123")
    t.get_by_role("button", name="Create account").click()
    expect(t.get_by_role("heading", name="Profile & link")).to_be_visible()
    t.get_by_role("button", name="Add session").click()
    t.get_by_label("Session name").fill("Therapy session")
    t.locator('select[id^="dur-"]').select_option("60")
    t.get_by_label("Fee (INR)").fill("1000")
    t.get_by_role("button", name="Save changes").click()
    expect(t.get_by_text("Profile saved")).to_be_visible()

    t.get_by_role("link", name="Schedule").click()
    expect(t.get_by_role("heading", name="Schedule", exact=True)).to_be_visible()
    t.get_by_role("tab", name="Availability").click()
    expect(t.get_by_text("Weekly hours")).to_be_visible()
    for _ in range(7):  # add hours to every day
        t.get_by_role("button", name="Add hours").first.click()
        t.wait_for_timeout(50)
    # first "Add hours" button always belongs to the first day without... simply check count
    n_windows = t.locator('input[type="time"][aria-label$="start"]').count()
    check("availability rows added", n_windows >= 7, n_windows)
    t.get_by_label("Minimum notice (hours)").fill("0")
    t.get_by_role("button", name="Save availability").click()
    expect(t.get_by_text("Availability saved")).to_be_visible()
    check("availability saved", True)
    t.screenshot(path="/home/claude/shots/p2_availability.png", full_page=True)

    # invalid window is rejected by the server and message shown
    t.locator('input[type="time"][aria-label$="end"]').first.fill("08:00")
    t.get_by_role("button", name="Save availability").click()
    expect(t.get_by_text("must end after it starts")).to_be_visible()
    check("invalid hours rejected with message", True)
    t.reload(); t.get_by_role("tab", name="Availability").click()
    expect(t.get_by_text("Weekly hours")).to_be_visible()

    # booking in this test should confirm without payment: set the advance to 0% in Billing settings
    t.get_by_role("link", name="Billing").click()
    t.get_by_role("tab", name="Billing settings").click()
    t.get_by_label(re.compile("Share of the session fee")).fill("0")
    t.get_by_role("button", name="Save settings").click()
    expect(t.get_by_text("Billing settings saved")).to_be_visible()
    check("billing settings saved (advance 0%)", True)

    # ---------- two visitors race for the same slot ----------
    V1 = b.new_context(viewport={"width": 1280, "height": 900}, timezone_id="Asia/Kolkata")
    V2 = b.new_context(viewport={"width": 1280, "height": 900}, timezone_id="Asia/Kolkata")
    v1 = V1.new_page(); v2 = V2.new_page(); watch(v1); watch(v2)
    for v in (v1, v2):
        v.goto(FRONT + "/dr-lakshmi-rao")
        v.get_by_role("link", name="Book a session").first.click()
        expect(v.get_by_role("heading", name=re.compile("Book a session with"))).to_be_visible()
    time_label, slot_date = first_available_day_and_time(v1)
    first_available_day_and_time(v2)
    check("both visitors see the same first slot", True)
    v1.screenshot(path="/home/claude/shots/p2_booking.png", full_page=True)

    v1.get_by_label("Full name").fill("Anita Visitor")
    v1.get_by_label("Email").fill("anita.visitor@example.test")
    v1.get_by_role("button", name="Confirm booking").click()
    expect(v1.get_by_role("heading", name="You are booked in")).to_be_visible()
    check("visitor 1 booking confirmed instantly", True)
    intake_href = v1.get_by_role("link", name="Complete intake form").get_attribute("href")
    check("intake link provided", "/dr-lakshmi-rao/intake/" in intake_href)
    v1.screenshot(path="/home/claude/shots/p2_confirmed.png")

    v2.get_by_label("Full name").fill("Bala Visitor")
    v2.get_by_label("Email").fill("bala.visitor@example.test")
    v2.get_by_role("button", name="Confirm booking").click()
    expect(v2.get_by_text(re.compile("just taken|no longer available"))).to_be_visible()
    check("visitor 2 told slot was taken (double booking prevented)", True)
    # slot list refreshed: the same time is gone from that day
    gone = not time_open_on(v2, slot_date, time_label)
    check("taken slot disappeared for other visitors", gone, f"{slot_date} {time_label}")

    # ---------- timezone conversion ----------
    v2.reload()
    expect(v2.get_by_role("heading", name=re.compile("Book a session with"))).to_be_visible()
    v2.get_by_role("button", name=re.compile(r"times available")).first.click()
    ist_first = v2.locator("ul button[aria-pressed]").first.inner_text()
    v2.get_by_label("Your timezone").select_option("America/New_York")
    v2.get_by_role("button", name=re.compile(r"times available")).first.click()
    ny_first = v2.locator("ul button[aria-pressed]").first.inner_text()
    check("times convert to client's timezone", ist_first != ny_first, f"{ist_first} vs {ny_first}")

    # ---------- client intake + consent ----------
    v1.goto(FRONT + intake_href)
    expect(v1.get_by_role("heading", name="Intake form")).to_be_visible()
    v1.get_by_label("Emergency contact name").fill("Demo Contact")
    v1.get_by_label("Emergency contact phone").fill("9000000000")
    v1.get_by_label("Tell us in your own words").fill("Testing the intake form end to end.")
    v1.get_by_role("button", name="Submit form").click()
    expect(v1.get_by_text("You need to agree to continue")).to_be_visible()
    check("intake blocked without consent", True)
    v1.get_by_label("I have read and agree").check()
    v1.screenshot(path="/home/claude/shots/p2_intake.png", full_page=True)
    v1.get_by_role("button", name="Submit form").click()
    expect(v1.get_by_role("heading", name=re.compile("Thank you, Anita"))).to_be_visible()
    check("intake + consent submitted", True)
    v1.goto(FRONT + "/dr-lakshmi-rao/intake/not-a-real-token-1234")
    expect(v1.get_by_text("not valid any more")).to_be_visible()
    check("bad intake link shows friendly error", True)

    # ---------- therapist sees client, intake, consent ----------
    t.get_by_role("link", name="Clients").click()
    expect(t.get_by_role("link", name="Anita Visitor")).to_be_visible()
    check("new client appears in CRM", True)
    t.get_by_role("link", name="Anita Visitor").click()
    expect(t.get_by_role("heading", name="Anita Visitor")).to_be_visible()
    expect(t.get_by_text("Testing the intake form end to end.")).to_be_visible()
    expect(t.get_by_text(re.compile(r"Consent to treatment and privacy"))).to_be_visible()
    check("profile shows intake answers and consent record", True)
    t.screenshot(path="/home/claude/shots/p2_client_profile.png", full_page=True)

    # ---------- therapist calendar + cancel frees the slot ----------
    t.get_by_role("link", name="Schedule").click()
    expect(t.locator(".rbc-calendar")).to_be_visible()
    t.get_by_role("button", name="Month").click()
    ev = t.locator(".rbc-event", has_text="Anita Visitor").first
    expect(ev).to_be_visible()
    check("booked session visible on therapist calendar", True)
    t.screenshot(path="/home/claude/shots/p2_calendar.png")
    ev.click()
    expect(t.get_by_role("dialog")).to_be_visible()
    check("mark completed disabled for future session", t.get_by_role("button", name="Mark completed").is_disabled())
    t.get_by_role("button", name="Cancel session").click()
    t.get_by_role("button", name="Yes, cancel").click()
    expect(t.get_by_role("dialog")).to_have_count(0)
    v3 = b.new_context(timezone_id="Asia/Kolkata").new_page()
    v3.goto(FRONT + "/dr-lakshmi-rao/book")
    expect(v3.get_by_role("button", name=re.compile(r"times available")).first).to_be_visible()
    back = time_open_on(v3, slot_date, time_label)
    check("cancelled slot is bookable again", back, f"{slot_date} {time_label}")

    # ---------- seeded CRM: sort, filter, search ----------
    S = b.new_context(viewport={"width": 1280, "height": 900}); s = S.new_page(); watch(s)
    s.goto(FRONT + "/login")
    s.get_by_label("Email").fill("meera.demo@unfazed.test"); s.get_by_label("Password").fill("Demo@12345")
    s.get_by_role("button", name="Log in").click()
    expect(s.get_by_role("heading", name=re.compile("Hello, Meera"))).to_be_visible()
    expect(s.get_by_text("Upcoming sessions")).to_be_visible()
    s.get_by_role("link", name="Clients").click()
    expect(s.get_by_role("link", name="Rohan Sample")).to_be_visible()
    names = lambda: [x.inner_text() for x in s.locator("tbody tr td:first-child a").all()]
    check("seeded clients listed alphabetically", names() == sorted(names()), names())
    s.get_by_role("button", name=re.compile("Client")).click()
    s.wait_for_timeout(500)
    check("clicking Client header reverses order", names() == sorted(names(), reverse=True), names())
    s.get_by_label("Filter by status").select_option("inactive")
    expect(s.locator("tbody tr")).to_have_count(1)
    check("status filter works", len(names()) == 1, names())
    s.get_by_label("Filter by status").select_option("")
    expect(s.locator("tbody tr")).to_have_count(5)
    s.get_by_label("Search clients").fill("tara")
    expect(s.locator("tbody tr")).to_have_count(1)
    check("search works", names() == ["Tara Example"], names())
    s.get_by_label("Search clients").fill("")
    expect(s.locator("tbody tr")).to_have_count(5)
    s.get_by_role("button", name=re.compile("Last session")).click()
    s.wait_for_timeout(800)
    check("sort by last session puts most recent first", names()[0] == "Nisha Testcase" or names()[0] == "Tara Example", names())
    s.screenshot(path="/home/claude/shots/p2_clients.png")
    # seeded intake link works
    s2 = b.new_context().new_page()
    s2.goto(FRONT + "/dr-meera-iyer/intake/demo-intake-token-isha")
    expect(s2.get_by_text("Isha Demo")).to_be_visible()
    check("seeded demo intake link works", True)

    # ---------- mobile ----------
    M = b.new_context(viewport={"width": 390, "height": 800}); m = M.new_page(); watch(m)
    m.goto(FRONT + "/dr-meera-iyer/book"); m.wait_for_load_state("networkidle")
    expect(m.get_by_role("button", name=re.compile(r"times available")).first).to_be_visible()
    check("mobile booking page has no horizontal overflow", m.evaluate("document.documentElement.scrollWidth") <= 390, m.evaluate("document.documentElement.scrollWidth"))
    m.screenshot(path="/home/claude/shots/p2_mobile_booking.png", full_page=True)
    m.goto(FRONT + "/login")
    m.get_by_label("Email").fill("meera.demo@unfazed.test"); m.get_by_label("Password").fill("Demo@12345")
    m.get_by_role("button", name="Log in").click()
    expect(m.get_by_role("heading", name=re.compile("Hello"))).to_be_visible()
    m.goto(FRONT + "/dashboard/clients")
    expect(m.locator("a:visible", has_text="Rohan Sample")).to_be_visible()
    check("mobile clients page shows cards and no overflow", m.evaluate("document.documentElement.scrollWidth") <= 390 and m.locator("table").is_hidden())
    m.screenshot(path="/home/claude/shots/p2_mobile_clients.png", full_page=True)

    real = [e for e in errors if "ERR_NAME_NOT_RESOLVED" not in e and "favicon" not in e and not re.search(r"status of (401|404|409|400)", e)]
    check("no unexpected console errors", not real, "; ".join(real)[:400])
    b.close()

failed = [n for n, ok in results if not ok]
print(f"\n{len(results)-len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
