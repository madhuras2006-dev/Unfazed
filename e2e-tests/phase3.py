import sys, re, json
from playwright.sync_api import sync_playwright, expect

FRONT = "http://localhost:5173"; API = "http://localhost:5000"
results = []
def check(name, cond, extra=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name + (f"  [{extra}]" if extra and not cond else ""), flush=True)

PRIVATE_TEXT = "Demo text for private clinical impressions"

def api_call(page, method, path, body=None):
    return page.evaluate("""async ([m, p, b]) => {
      const t = localStorage.getItem('unfazed_token');
      const r = await fetch('http://localhost:5000/api' + p, {method: m, headers: {'Content-Type': 'application/json', ...(t ? {Authorization: 'Bearer ' + t} : {})}, body: b ? JSON.stringify(b) : undefined});
      return {status: r.status, body: await r.json().catch(() => null)};
    }""", [method, path, body])

def pick_first_time(pg):
    """Picks the first open time on the first open day. Returns (time label, date) so later checks compare the SAME day."""
    day = pg.get_by_role("button", name=re.compile(r"times available")).first
    date = day.get_attribute("aria-label")[:10]
    day.click()
    t = pg.locator("ul button[aria-pressed]").first
    expect(t).to_be_visible(); label = t.inner_text(); t.click(); return label, date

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

    # ===== therapist sets up =====
    T = b.new_context(viewport={"width": 1280, "height": 900}, timezone_id="Asia/Kolkata"); t = T.new_page(); watch(t)
    t.goto(FRONT + "/register")
    t.get_by_label("Full name").fill("Dr. Farah Khan"); t.get_by_label("Email").fill("farah.e2e@unfazed.test"); t.get_by_label("Password").fill("Passw0rd!123")
    t.get_by_role("button", name="Create account").click()
    expect(t.get_by_role("heading", name="Profile & link")).to_be_visible()
    t.get_by_role("button", name="Add session").click()
    t.get_by_label("Session name").fill("Therapy session"); t.locator('select[id^="dur-"]').select_option("60"); t.get_by_label("Fee (INR)").fill("1000")
    t.get_by_role("button", name="Save changes").click(); expect(t.get_by_text("Profile saved")).to_be_visible()
    api_call(t, "PUT", "/scheduling/availability", {"weeklyTemplate": [{"dayOfWeek": d, "startTime": "09:00", "endTime": "17:00"} for d in range(7)], "minNoticeHours": 0})

    # billing settings via UI: GST details
    t.get_by_role("link", name="Billing").click()
    t.get_by_role("tab", name="Billing settings").click()
    t.get_by_label("Business or legal name").fill("Farah Khan Counselling")
    t.get_by_label("GSTIN (optional)").fill("BADGSTIN")
    t.get_by_role("button", name="Save settings").click()
    expect(t.get_by_text("GSTIN looks invalid")).to_be_visible(); check("invalid GSTIN rejected with a clear message", True)
    t.get_by_label("GSTIN (optional)").fill("29ABCDE1234F1Z5"); t.get_by_label("GST rate (%)").fill("18")
    t.get_by_role("button", name="Save settings").click(); expect(t.get_by_text("Billing settings saved")).to_be_visible()
    check("GST billing settings saved", True)

    # package via UI
    t.get_by_role("tab", name="Packages").click()
    t.get_by_label("Package name").fill("3-session starter"); t.get_by_label("Number of sessions").select_option("3")
    t.get_by_label("Price per session (INR)").fill("800"); t.get_by_label("Valid for (days)").fill("30")
    t.get_by_role("button", name="Create package").click()
    expect(t.get_by_text("Package created")).to_be_visible()
    expect(t.get_by_text("3 sessions at ₹800 each = ₹2,400")).to_be_visible(); check("therapist created a 3-session package", True)

    # ===== visitor 1 books and pays =====
    V1 = b.new_context(viewport={"width": 1280, "height": 900}, timezone_id="Asia/Kolkata"); v1 = V1.new_page(); watch(v1)
    v1.goto(FRONT + "/dr-farah-khan")
    expect(v1.get_by_text("3-session starter")).to_be_visible(); check("package shown on the public page", True)
    v1.get_by_role("link", name="Book a session").first.click()
    expect(v1.get_by_role("heading", name=re.compile("Book a session with"))).to_be_visible()
    time_label, slot_date = pick_first_time(v1)
    v1.get_by_label("Full name").fill("Zoya Visitor"); v1.get_by_label("Email").fill("zoya.visitor@example.test")
    expect(v1.get_by_text("Due now to confirm")).to_be_visible(); check("booking page shows the amount due", "₹1,000" in v1.content())
    v1.get_by_role("button", name="Continue to payment").click()
    expect(v1.get_by_role("heading", name="Complete your payment")).to_be_visible()
    check("redirected to payment page with a hold timer", v1.get_by_role("timer").is_visible())
    expect(v1.get_by_text("Practice mode")).to_be_visible(); check("demo mode clearly labelled", True)
    v1.screenshot(path="/home/claude/shots/p3_pay.png", full_page=True)

    # while unpaid the slot is held for others
    v2 = b.new_context(timezone_id="Asia/Kolkata").new_page(); watch(v2)
    v2.goto(FRONT + "/dr-farah-khan/book")
    expect(v2.get_by_role("button", name=re.compile(r"times available")).first).to_be_visible()
    held = not time_open_on(v2, slot_date, time_label)
    check("an unpaid booking holds the slot for other visitors", held, f"{slot_date} {time_label}")

    v1.get_by_role("button", name="Simulate a declined card").click()
    expect(v1.get_by_text("card was declined")).to_be_visible(); check("declined payment shows an error and allows retry", True)
    v1.get_by_role("button", name=re.compile(r"^Pay ₹1,000")).click()
    expect(v1.get_by_role("heading", name="You are booked in")).to_be_visible(); check("payment succeeds and booking is confirmed", True)
    link = v1.get_by_role("link", name="Download invoice (PDF)")
    expect(link).to_be_visible()
    href = link.get_attribute("href")
    pdf = v1.request.get(href)
    check("invoice PDF downloads for the payer", pdf.status == 200 and pdf.body()[:5] == b"%PDF-" and "pdf" in pdf.headers.get("content-type", ""))
    v1.screenshot(path="/home/claude/shots/p3_paid.png", full_page=True)
    check("tampered invoice link is refused", v1.request.get(href.replace("rt=", "rt=x")).status == 404)
    portal_href = v1.get_by_role("link", name="Open my client page").get_attribute("href")

    # ===== therapist sees it =====
    t.get_by_role("tab", name="Payments").click()
    expect(t.locator("tbody tr", has_text="Zoya Visitor")).to_be_visible()
    row = t.locator("tbody tr", has_text="Zoya Visitor").first
    check("billing table shows amount, 5% fee and net", all(x in row.inner_text() for x in ["₹1,000", "₹50", "₹950", "Paid"]), row.inner_text())
    t.screenshot(path="/home/claude/shots/p3_billing.png", full_page=True)
    with t.context.expect_page() as popup:
        row.get_by_role("button", name="Invoice").click()
    check("therapist can open the invoice", popup.value is not None)
    popup.value.close()
    t.get_by_role("link", name="Overview").click()
    expect(t.get_by_text("Collected this month")).to_be_visible(); check("dashboard shows collected amount", "₹1,000" in t.content())

    # refund flow
    t.get_by_role("link", name="Billing").click()
    t.locator("tbody tr", has_text="Zoya Visitor").first.get_by_role("button", name="Refund").click()
    expect(t.get_by_role("dialog")).to_be_visible()
    t.get_by_role("dialog").get_by_role("button", name=re.compile("^Refund")).click()
    expect(t.locator("tbody tr", has_text="Zoya Visitor").first.get_by_text("Refunded")).to_be_visible(); check("refund works and status updates", True)

    # ===== buy a package and use it =====
    v3 = b.new_context(viewport={"width": 1280, "height": 900}, timezone_id="Asia/Kolkata").new_page(); watch(v3)
    v3.goto(FRONT + "/dr-farah-khan")
    v3.get_by_role("link", name="Buy").click()
    expect(v3.get_by_role("heading", name="3-session starter")).to_be_visible()
    v3.get_by_label("Full name").fill("Imran Buyer"); v3.get_by_label("Email").fill("imran.buyer@example.test")
    v3.get_by_role("button", name="Continue to payment").click()
    expect(v3.get_by_role("heading", name="Complete your payment")).to_be_visible()
    check("package payment shows full price", "₹2,400" in v3.content())
    v3.get_by_role("button", name=re.compile(r"^Pay ₹2,400")).click()
    expect(v3.get_by_role("heading", name="Your package is ready")).to_be_visible(); check("package purchase completes", True)
    v3.get_by_role("link", name="Open my client page").click()
    expect(v3.get_by_text("3 of 3 sessions left")).to_be_visible(); check("client page shows the package with 3 sessions left", True)
    v3.screenshot(path="/home/claude/shots/p3_portal.png", full_page=True)
    v3.get_by_role("link", name="Book a session").first.click()
    expect(v3.get_by_role("heading", name=re.compile("Book a session with"))).to_be_visible()
    pick_first_time(v3)[0]
    expect(v3.get_by_label(re.compile("Use one session from my package"))).to_be_checked()
    expect(v3.get_by_text("Nothing to pay now")).to_be_visible(); check("booking with a package credit needs no payment", True)
    v3.get_by_role("button", name="Confirm booking").click()
    expect(v3.get_by_text("Paid with your package")).to_be_visible(); check("package credit used and balance shown", "2" in v3.get_by_text("Paid with your package").inner_text())

    # ===== seeded: notes private / shared =====
    S = b.new_context(viewport={"width": 1280, "height": 900}); s = S.new_page(); watch(s)
    s.goto(FRONT + "/login"); s.get_by_label("Email").fill("meera.demo@unfazed.test"); s.get_by_label("Password").fill("Demo@12345"); s.get_by_role("button", name="Log in").click()
    expect(s.get_by_role("heading", name=re.compile("Hello, Meera"))).to_be_visible()
    s.get_by_role("link", name="Notes").click()
    expect(s.get_by_text("Session notes (private)")).to_be_visible(); check("notes list shows private and shared notes", s.get_by_text("Between-session practice").is_visible())
    s.get_by_label("Filter by type").select_option("shared")
    expect(s.get_by_text("Session notes (private)")).to_have_count(0); check("type filter works", True)
    s.get_by_label("Filter by type").select_option("")

    # the client's portal must not contain the private text
    c = b.new_context(viewport={"width": 1280, "height": 900}).new_page(); watch(c)
    c.goto(FRONT + "/dr-meera-iyer/portal/demo-portal-token-rohan")
    expect(c.get_by_text("Between-session practice")).to_be_visible()
    check("client sees the shared note, rendered", c.get_by_text("slow breathing").is_visible())
    check("client page never contains the private note", PRIVATE_TEXT not in c.content() and "Session notes (private)" not in c.content())
    c.screenshot(path="/home/claude/shots/p3_client_notes.png", full_page=True)

    # make the private note shared: needs explicit confirmation
    s.get_by_text("Session notes (private)").click()
    expect(s.get_by_text("Edit note")).to_be_visible()
    s.get_by_label(re.compile("Shared with client")).check()
    s.get_by_role("button", name="Save note").click()
    expect(s.get_by_role("dialog")).to_be_visible(); check("sharing asks for confirmation", True)
    s.get_by_role("button", name="Keep it private").click()
    c.reload(); expect(c.get_by_text("Between-session practice")).to_be_visible()
    check("cancelling the confirmation keeps the note hidden", PRIVATE_TEXT not in c.content())
    s.get_by_role("button", name="Save note").click()
    s.get_by_role("dialog").get_by_role("button", name=re.compile("^Share with")).click()
    expect(s.get_by_text("The client can read this note")).to_be_visible()
    c.reload(); expect(c.get_by_text("Session notes (private)")).to_be_visible(); check("after confirming, the client can read it", PRIVATE_TEXT in c.content())
    s.get_by_label(re.compile("^Private")).check()
    s.get_by_role("button", name="Save note").click(); expect(s.get_by_text("Only you can see this note")).to_be_visible()
    c.reload(); expect(c.get_by_text("Between-session practice")).to_be_visible()
    check("making it private again hides it immediately", PRIVATE_TEXT not in c.content() and "Session notes (private)" not in c.content())

    # SOAP template: gated on the starter plan (Dr. Meera), available on the professional plan (Dr. Arjun)
    s.get_by_role("button", name="New note").click()
    s.get_by_label("Note format", exact=True).select_option("soap")
    expect(s.get_by_role("dialog")).to_be_visible(); check("SOAP template shows an upgrade prompt on the starter plan", "Professional" in s.get_by_role("dialog").inner_text())
    s.get_by_role("button", name="Not now").click()
    A = b.new_context(viewport={"width": 1280, "height": 900}); a = A.new_page(); watch(a)
    a.goto(FRONT + "/login"); a.get_by_label("Email").fill("arjun.demo@unfazed.test"); a.get_by_label("Password").fill("Demo@12345"); a.get_by_role("button", name="Log in").click()
    expect(a.get_by_role("heading", name=re.compile("Hello, Arjun"))).to_be_visible()
    a.get_by_role("link", name="Notes").click(); a.get_by_role("button", name="New note").first.click()
    a.get_by_label("Client", exact=True).select_option(label="Dev Demo")
    a.get_by_label("Title").fill("Intake review")
    a.get_by_label("Note format", exact=True).select_option("soap")
    expect(a.locator(".ProseMirror h3", has_text="Subjective")).to_be_visible(); check("SOAP template inserts its headings (professional plan)", a.locator(".ProseMirror h3").count() == 4)
    a.locator(".ProseMirror p").first.click(); a.keyboard.type("Typed with the rich text editor.")
    a.get_by_role("button", name="Bold").click(); a.keyboard.type(" bold words")
    a.screenshot(path="/home/claude/shots/p3_notes.png", full_page=True)
    check("new notes default to private", a.get_by_label(re.compile("^Private")).is_checked())
    a.get_by_role("button", name="Save note").click()
    expect(a.get_by_text("Only you can see this note")).to_be_visible()
    expect(a.get_by_text("Intake review")).to_be_visible(); check("new SOAP note saved and listed", True)
    a.goto(FRONT + "/dashboard/clients"); a.get_by_role("link", name="Dev Demo").click()
    expect(a.get_by_role("heading", name="Notes")).to_be_visible(); expect(a.get_by_text("Intake review")).to_be_visible(); check("note appears on the client profile", True)
    expect(a.get_by_role("heading", name="Payment history")).to_be_visible(); check("client profile has payment history", True)

    # ===== seeded portal with package + invoices =====
    c.goto(FRONT + "/dr-meera-iyer/portal/demo-portal-token-tara")
    expect(c.get_by_text("4 of 6 sessions left")).to_be_visible(); check("seeded client page shows package balance", True)
    check("seeded client page lists invoices", c.get_by_role("link", name="Invoice").count() >= 2)
    inv = c.request.get(c.get_by_role("link", name="Invoice").first.get_attribute("href"))
    check("client can download their own invoice", inv.status == 200 and inv.body()[:5] == b"%PDF-")
    other = c.request.get(f"{API}/api/portal/demo-portal-token-rohan/payments/" )
    ids = [x["id"] for x in other.json()["payments"]]
    cross = c.request.get(f"{API}/api/portal/demo-portal-token-tara/payments/{ids[0]}/invoice")
    check("one client cannot download another client's invoice", cross.status == 404)

    # ===== mobile =====
    for name, ctxpage, url in [("portal", None, "/dr-meera-iyer/portal/demo-portal-token-tara")]:
        M = b.new_context(viewport={"width": 390, "height": 800}); m = M.new_page(); watch(m)
        m.goto(FRONT + url); expect(m.get_by_role("heading", name=re.compile("Hello, Tara"))).to_be_visible()
        check("mobile client page: no horizontal overflow", m.evaluate("document.documentElement.scrollWidth") <= 390, m.evaluate("document.documentElement.scrollWidth"))
        m.screenshot(path="/home/claude/shots/p3_mobile_portal.png", full_page=True)
    m.goto(FRONT + "/login"); m.get_by_label("Email").fill("meera.demo@unfazed.test"); m.get_by_label("Password").fill("Demo@12345"); m.get_by_role("button", name="Log in").click()
    expect(m.get_by_role("heading", name=re.compile("Hello"))).to_be_visible()
    for url, head in [("/dashboard/billing", "Billing"), ("/dashboard/notes", "Notes")]:
        m.goto(FRONT + url); expect(m.get_by_role("heading", name=head, exact=True)).to_be_visible(); m.wait_for_timeout(500)
        check(f"mobile {head.lower()} page: page itself does not overflow", m.evaluate("document.documentElement.scrollWidth") <= 390, m.evaluate("document.documentElement.scrollWidth"))
    m.screenshot(path="/home/claude/shots/p3_mobile_notes.png", full_page=True)

    real = [e for e in errors if "ERR_NAME_NOT_RESOLVED" not in e and "favicon" not in e and not re.search(r"status of (400|401|404|409|402)", e)]
    check("no unexpected console errors", not real, "; ".join(real)[:500])
    b.close()

failed = [n for n, ok in results if not ok]
print(f"\n{len(results)-len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
