import sys, re
from playwright.sync_api import sync_playwright, expect

FRONT = "http://localhost:5173"
results = []
def check(name, cond, extra=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name + (f"  [{extra}]" if extra and not cond else ""))

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=None) if False else p.chromium.launch()
    ctx = b.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

    page.goto(FRONT); page.wait_for_load_state("networkidle")
    check("landing renders headline", page.get_by_role("heading", name=re.compile("Run your whole practice")).is_visible())
    page.screenshot(path="/home/claude/shots/landing.png")

    # register
    page.get_by_role("link", name="Create your link").first.click()
    page.get_by_label("Full name").fill("Dr. Kavya Menon")
    page.get_by_label("Email").fill("kavya.e2e@unfazed.test")
    page.get_by_label("Password").fill("Passw0rd!123")
    page.get_by_role("button", name="Create account").click()
    page.wait_for_url("**/dashboard/profile")
    expect(page.get_by_role("heading", name="Profile & link")).to_be_visible(); check("register lands on profile editor", True)
    check("slug auto-generated", page.locator("#slug").input_value() == "dr-kavya-menon")

    # edit profile
    page.get_by_label("Title").fill("Counselling Psychologist")
    page.get_by_label("City").fill("Pune")
    page.get_by_label("One-line introduction").fill("Gentle, practical therapy for students.")
    page.get_by_label("About you").fill("I help students manage exam stress and build healthy routines. " * 2)
    page.get_by_label("Specializations").fill("Exam stress, Anxiety")
    page.get_by_label("Languages").fill("English, Marathi")
    page.get_by_role("button", name="Add session").click()
    page.get_by_label("Session name").fill("Student counselling")
    page.locator('select[id^="dur-"]').select_option("45")
    page.get_by_label("Fee (INR)").fill("1200")
    page.locator("#slug").fill("dr-kavya")
    page.wait_for_timeout(900)
    check("slug availability shown", page.get_by_text("This link is available").is_visible())
    page.screenshot(path="/home/claude/shots/profile_editor.png", full_page=True)
    page.get_by_role("button", name="Save changes").click()
    expect(page.get_by_text("Profile saved")).to_be_visible()
    check("profile saved message", True)

    # taken slug blocked
    page.locator("#slug").fill("dr-meera-iyer")
    page.wait_for_timeout(900)
    check("taken slug flagged", page.get_by_text("Already taken").is_visible())
    check("save disabled for taken slug", page.get_by_role("button", name="Save changes").is_disabled())
    page.locator("#slug").fill("dr-kavya")

    # dashboard
    page.get_by_role("link", name="Overview").click()
    check("dashboard shows branded link", page.locator('input[aria-label="Page for clients"]').input_value().endswith("/dr-kavya"))
    check("checklist complete 4 of 4", page.get_by_text("4 of 4 done").is_visible())
    page.screenshot(path="/home/claude/shots/dashboard.png")

    # public page as anonymous visitor
    anon = b.new_context(viewport={"width": 1280, "height": 900}).new_page()
    anon.goto(f"{FRONT}/dr-kavya"); anon.wait_for_load_state("networkidle")
    check("public page hero", anon.get_by_role("heading", name="Dr. Kavya Menon", exact=True).is_visible())
    check("public page service card", anon.get_by_text("Student counselling").is_visible() and anon.get_by_text("₹1,200").is_visible())
    check("public page specializations", anon.get_by_text("Exam stress", exact=True).is_visible())
    check("OG title meta set", "Dr. Kavya Menon" in (anon.locator('meta[property="og:title"]').get_attribute("content") or ""))
    check("no email leaked on public page", "kavya.e2e" not in anon.content())
    anon.screenshot(path="/home/claude/shots/public_profile.png", full_page=True)

    # seeded sample page + 404 + protected route
    anon.goto(f"{FRONT}/dr-meera-iyer"); anon.wait_for_load_state("networkidle")
    check("seeded sample page renders", anon.get_by_role("heading", name="Dr. Meera Iyer", exact=True).is_visible())
    anon.goto(f"{FRONT}/no-such-person"); anon.wait_for_load_state("networkidle")
    check("unknown slug shows friendly 404", anon.get_by_text("We could not find this page").is_visible())
    anon.goto(f"{FRONT}/dashboard"); anon.wait_for_url("**/login")
    check("dashboard requires login", True)
    anon.goto(f"{FRONT}/login"); anon.wait_for_load_state("networkidle")
    check("/login is not treated as a slug", anon.get_by_role("heading", name="Welcome back").is_visible())

    # logout & login (wrong then right)
    page.get_by_role("button", name="Log out").first.click()
    page.wait_for_url("**/login")
    page.get_by_label("Email").fill("kavya.e2e@unfazed.test")
    page.get_by_label("Password").fill("wrongpassword")
    page.get_by_role("button", name="Log in").click()
    expect(page.get_by_text("Incorrect email or password")).to_be_visible(); check("wrong password message", True)
    page.get_by_label("Password").fill("Passw0rd!123")
    page.get_by_role("button", name="Log in").click()
    page.wait_for_url("**/dashboard")
    expect(page.get_by_role("heading", name=re.compile("Hello, Kavya"))).to_be_visible(); check("login works", page.get_by_role("heading", name=re.compile("Hello, Kavya")).is_visible())
    page.reload(); page.wait_for_load_state("networkidle")
    check("session survives reload", page.get_by_role("heading", name=re.compile("Hello, Kavya")).is_visible())

    # mobile
    m = b.new_context(viewport={"width": 390, "height": 800}).new_page()
    m.goto(f"{FRONT}/dr-meera-iyer"); m.wait_for_load_state("networkidle")
    sw = m.evaluate("document.documentElement.scrollWidth"); 
    check("mobile: no horizontal overflow", sw <= 390, f"scrollWidth={sw}")
    m.screenshot(path="/home/claude/shots/mobile_profile.png", full_page=True)

    real_errors = [e for e in errors if "ERR_NAME_NOT_RESOLVED" not in e and "favicon" not in e and "401" not in e and "404" not in e and "409" not in e]
    check("no unexpected browser console errors", not real_errors, "; ".join(real_errors)[:300])
    b.close()

failed = [n for n, ok in results if not ok]
print(f"\n{len(results)-len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
