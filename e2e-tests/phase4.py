import sys, re
from playwright.sync_api import sync_playwright, expect

FRONT = "http://localhost:5173"; API = "http://localhost:5000"
results = []
def check(name, cond, extra=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name + (f"  [{extra}]" if extra and not cond else ""), flush=True)

def login(pg, email):
    pg.goto(FRONT + "/login"); pg.get_by_label("Email").fill(email); pg.get_by_label("Password").fill("Demo@12345"); pg.get_by_role("button", name="Log in").click()
    expect(pg.get_by_role("heading", name=re.compile("Hello,"))).to_be_visible()

with sync_playwright() as p:
    b = p.chromium.launch()
    errors = []
    def watch(pg):
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

    # ===== landing: pricing from the database, find-a-therapist =====
    V = b.new_context(viewport={"width": 1280, "height": 900}); v = V.new_page(); watch(v)
    v.goto(FRONT); expect(v.get_by_role("heading", name="Simple plans")).to_be_visible()
    txt = v.locator("#pricing-heading").locator("xpath=ancestor::section").inner_text()
    check("landing shows all three plans with database prices", all(x in txt for x in ["Starter", "Professional", "Practice", "₹999", "₹2,499", "Free"]), txt[:200])
    v.screenshot(path="/home/claude/shots/p4_pricing.png", full_page=True)
    v.get_by_label("Your name").fill("Seeker Person"); v.get_by_label("Email").fill("seeker.e2e@example.test")
    v.get_by_label("What would you like help with?").select_option("Anxiety"); v.get_by_label("Preferred language").select_option("English")
    v.get_by_role("button", name="Match me with a therapist").click()
    expect(v.get_by_text(re.compile("We matched you with"))).to_be_visible()
    check("platform enquiry is matched to a therapist whose plan includes enquiries", "Dr. Kabir Sen" in v.content())

    # profile contact form
    v.goto(FRONT + "/dr-meera-iyer"); expect(v.get_by_role("heading", name="Get in touch")).to_be_visible()
    v.get_by_label("Your name").fill("Contact Person"); v.get_by_label("Email").fill("contact.e2e@example.test"); v.get_by_label(re.compile("Message for")).fill("Do you offer weekend slots?")
    v.get_by_role("button", name="Send enquiry").click(); expect(v.get_by_text(re.compile("will get back to you"))).to_be_visible(); check("contact form on a therapist page works", True)

    # ===== Dr. Meera (starter plan): limits show as upgrade prompts =====
    M = b.new_context(viewport={"width": 1280, "height": 900}); m = M.new_page(); watch(m)
    login(m, "meera.demo@unfazed.test")
    m.get_by_role("link", name="Clients").click()
    expect(m.get_by_text(re.compile(r"4 of 5"))).to_be_visible(); check("clients page shows the active client allowance", True)
    m.get_by_role("button", name="Add client").first.click()
    m.get_by_label("Full name").fill("Fifth Client"); m.get_by_label("Email").fill("fifth.e2e@example.test"); m.get_by_role("button", name="Add client").last.click()
    expect(m.get_by_text("Client added")).to_be_visible(); m.get_by_role("button", name="Done").click()
    expect(m.get_by_text(re.compile(r"5 of 5"))).to_be_visible()
    m.get_by_role("button", name="Add client").first.click()
    m.get_by_label("Full name").fill("Sixth Client"); m.get_by_label("Email").fill("sixth.e2e@example.test"); m.get_by_role("button", name="Add client").last.click()
    dlg = m.get_by_role("dialog").filter(has_text="upgrade needed")
    expect(dlg).to_be_visible(); t = dlg.inner_text()
    check("6th client triggers the upgrade prompt with limit, usage and price", all(x in t for x in ["5 of 5", "Professional", "₹999"]), t)
    m.screenshot(path="/home/claude/shots/p4_upgrade_prompt.png")
    dlg.get_by_role("button", name="Not now").click()
    m.get_by_role("button", name="Cancel").click()

    m.get_by_role("link", name="Analytics").click()
    expect(m.get_by_role("heading", name="Analytics", exact=True)).to_be_visible()
    check("analytics defaults to the history the plan allows", m.get_by_role("button", name="1 month", exact=False).first.get_attribute("aria-pressed") == "true")
    m.get_by_role("button", name=re.compile("^6 months")).click()
    expect(m.get_by_role("dialog").filter(has_text="Analytics history")).to_be_visible(); check("longer history shows an upgrade prompt", True)
    m.get_by_role("button", name="Not now").click()
    check("range stays on the allowed value", m.get_by_role("button", name=re.compile("^1 month")).get_attribute("aria-pressed") == "true")
    m.get_by_role("button", name="See what is included").click()
    expect(m.get_by_role("dialog")).to_contain_text("Practice"); check("advanced analytics prompt points to the plan that has it", True)
    m.get_by_role("button", name="Not now").click()

    # upgrade through the plan page (demo checkout)
    m.get_by_role("link", name="Plan").click()
    expect(m.get_by_role("heading", name="Your plan")).to_be_visible()
    check("plan page lists the three plans from the database", all(m.get_by_role("heading", name=n).is_visible() for n in ["Starter", "Professional", "Practice"]))
    m.screenshot(path="/home/claude/shots/p4_plans.png", full_page=True)
    m.get_by_role("button", name="Upgrade to Professional").click()
    expect(m.get_by_role("dialog").get_by_text("Practice mode")).to_be_visible()
    m.get_by_role("dialog").get_by_role("button", name=re.compile(r"^Pay ₹999")).click()
    expect(m.get_by_text("You are now on the Professional plan")).to_be_visible(); check("upgrade payment completes and the plan changes", True)
    m.get_by_role("link", name="Analytics").click()
    m.get_by_role("button", name=re.compile("^6 months")).click()
    m.wait_for_timeout(700)
    check("6 months of history now works without a prompt", m.get_by_role("dialog").count() == 0 and m.get_by_role("button", name=re.compile("^6 months")).get_attribute("aria-pressed") == "true")
    m.get_by_role("link", name="Clients").click(); expect(m.get_by_text(re.compile(r"5 of 50"))).to_be_visible(); check("new client allowance applies at once", True)
    m.get_by_role("link", name="Notes").click(); m.get_by_role("button", name="New note").first.click()
    m.get_by_label("Note format", exact=True).select_option("dap")
    expect(m.locator(".ProseMirror h3", has_text="Data")).to_be_visible(); check("note templates unlocked by the upgrade", True)

    # ===== leads =====
    m.get_by_role("link", name="Enquiries").click()
    expect(m.get_by_text("Anika Enquiry")).to_be_visible(); expect(m.get_by_text("Contact Person")).to_be_visible()
    m.get_by_role("listitem").filter(has_text="Contact Person").get_by_role("button", name="Add as client").click()
    expect(m.get_by_role("dialog").get_by_text("Client added")).to_be_visible(); check("an enquiry converts to a client with an intake link", "/intake/" in m.get_by_role("dialog").locator("input").input_value())
    m.get_by_role("button", name="Done").click()

    # ===== chat =====
    C = b.new_context(viewport={"width": 1000, "height": 900}); c = C.new_page(); watch(c)
    m.get_by_role("link", name="Messages").click()
    expect(m.get_by_role("button", name=re.compile("Rohan Sample"))).to_be_visible()
    check("conversation list shows an unread badge", m.get_by_role("button", name=re.compile("Rohan Sample")).get_by_label("1 unread").is_visible())
    m.get_by_role("button", name=re.compile("Rohan Sample")).click()
    chat = m.get_by_role("region", name="Rohan Sample")
    expect(chat.get_by_text("Of course. I have a slot at 3 pm on Monday.")).to_be_visible(); expect(chat.get_by_text("That works, thank you!")).to_be_visible(); check("message history loads", True)
    c.goto(FRONT + "/dr-meera-iyer/portal/demo-portal-token-rohan")
    expect(c.get_by_role("heading", name=re.compile("Hello, Rohan"))).to_be_visible()
    expect(c.get_by_text("Live").first).to_be_visible(); expect(m.get_by_text("Live").first).to_be_visible()
    # client -> therapist, live, no reload
    c.get_by_label("Write a message").fill("<b>Live</b> message from the client")
    c.get_by_role("button", name="Send").click()
    expect(chat.get_by_text("<b>Live</b> message from the client")).to_be_visible()
    check("client message reaches the therapist live, shown as plain text", chat.locator("b", has_text="Live").count() == 0)
    # typing indicator
    m.get_by_label("Write a message").press_sequentially("Sure, ", delay=60)
    expect(c.get_by_text(re.compile("Your therapist is typing"))).to_be_visible(); check("typing indicator shows on the other side", True)
    m.get_by_label("Write a message").fill("Sure, see you then.")
    m.get_by_role("button", name="Send").click()
    expect(c.get_by_role("region", name=re.compile("Message Dr. Meera")).get_by_text("Sure, see you then.")).to_be_visible(); check("therapist reply reaches the client live", True)
    expect(chat.get_by_text("Seen")).to_be_visible(); check("read receipt appears for the therapist's message", True)
    m.screenshot(path="/home/claude/shots/p4_chat.png", full_page=True)
    c.screenshot(path="/home/claude/shots/p4_client_chat.png", full_page=True)

    # ===== notifications log =====
    m.get_by_role("link", name="Notifications").click()
    expect(m.get_by_role("heading", name="Notifications")).to_be_visible()
    expect(m.get_by_text("24-hour reminder").first).to_be_visible(); check("notification log shows booking confirmations and scheduled reminders", m.locator("tbody").get_by_text("Booking confirmed").first.is_visible() and m.locator("tbody").get_by_text("Scheduled", exact=True).first.is_visible())
    m.get_by_label("Filter by status").select_option("scheduled")
    m.wait_for_timeout(500)
    check("status filter shows only scheduled reminders", m.locator("tbody tr").count() > 0 and all("Scheduled" in r for r in [x.inner_text() for x in m.locator("tbody tr").all()]) )
    m.screenshot(path="/home/claude/shots/p4_notifications.png", full_page=True)

    # ===== Dr. Kabir (top plan): analytics with real aggregations =====
    K = b.new_context(viewport={"width": 1280, "height": 900}); k = K.new_page(); watch(k)
    login(k, "kabir.demo@unfazed.test")
    k.get_by_role("link", name="Analytics").click()
    expect(k.get_by_text("Revenue by month")).to_be_visible()
    expect(k.locator(".recharts-wrapper").first).to_be_visible(); check("revenue chart renders", k.locator(".recharts-wrapper").count() >= 1)
    expect(k.get_by_text("Revenue by session type")).to_be_visible(); expect(k.get_by_text("No-show rate by month")).to_be_visible()
    check("advanced charts are available on the top plan", k.locator(".recharts-wrapper").count() >= 4, k.locator(".recharts-wrapper").count())
    check("stat cards show real numbers", all(x in k.content() for x in ["You received", "Active clients", "No-show rate", "New clients"]))
    k.get_by_role("button", name=re.compile("^12 months")).click(); k.wait_for_timeout(600)
    check("12 months works on the top plan with no prompt", k.get_by_role("dialog").count() == 0 and k.get_by_role("button", name=re.compile("^12 months")).get_attribute("aria-pressed") == "true")
    k.screenshot(path="/home/claude/shots/p4_analytics.png", full_page=True)
    k.get_by_role("link", name="Clients").click(); expect(k.get_by_role("link", name="Aarav Demo")).to_be_visible()
    check("unlimited plan shows no client cap", "of 5" not in k.content() and "of 50" not in k.content())

    # ===== mobile =====
    Mob = b.new_context(viewport={"width": 390, "height": 800}); mo = Mob.new_page(); watch(mo)
    login(mo, "kabir.demo@unfazed.test")
    for url, head in [("/dashboard/analytics", "Analytics"), ("/dashboard/subscription", "Your plan"), ("/dashboard/messages", "Messages"), ("/dashboard/notifications", "Notifications")]:
        mo.goto(FRONT + url); expect(mo.get_by_role("heading", name=head, exact=True)).to_be_visible(); mo.wait_for_timeout(600)
        check(f"mobile {head.lower()}: no horizontal overflow", mo.evaluate("document.documentElement.scrollWidth") <= 390, mo.evaluate("document.documentElement.scrollWidth"))
    mo.goto(FRONT + "/dashboard/analytics"); mo.wait_for_timeout(800); mo.screenshot(path="/home/claude/shots/p4_mobile_analytics.png", full_page=True)
    c2 = b.new_context(viewport={"width": 390, "height": 800}).new_page(); watch(c2)
    c2.goto(FRONT + "/dr-meera-iyer/portal/demo-portal-token-tara"); expect(c2.get_by_role("heading", name=re.compile("Hello, Tara"))).to_be_visible(); c2.wait_for_timeout(600)
    check("mobile client page with chat: no horizontal overflow", c2.evaluate("document.documentElement.scrollWidth") <= 390, c2.evaluate("document.documentElement.scrollWidth"))

    real = [e for e in errors if "ERR_NAME_NOT_RESOLVED" not in e and "favicon" not in e and not re.search(r"status of (400|401|402|403|404|409)", e)]
    check("no unexpected console errors", not real, "; ".join(real)[:500])
    b.close()

failed = [n for n, ok in results if not ok]
print(f"\n{len(results)-len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
