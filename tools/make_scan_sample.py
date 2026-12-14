"""Make a realistic test file: a 2-page paper intake form, filled in, printed,
signed and run through an office scanner. The PDF holds only page IMAGES (no
text layer), like a real scan, so the importer has to read it with OCR.
Everything on the form is fictional.

    python tools/make_scan_sample.py   ->  samples/6 - Scanned paper form - shoulder pain.pdf
Needs Pillow.
"""
import os
import random
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "samples", "6 - Scanned paper form - shoulder pain.pdf")
DPI, W, H = 200, 1700, 2200
FONTS = "/usr/share/fonts/truetype/liberation/"


def font(name, size):
    for path in (FONTS + name, "C:/Windows/Fonts/arial.ttf"):
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            pass
    return ImageFont.load_default()


SANS, BOLD, MONO = (font("LiberationSans-Regular.ttf", 27), font("LiberationSans-Bold.ttf", 28),
                    font("LiberationMono-Regular.ttf", 28))
TITLE, SMALL = font("LiberationSans-Bold.ttf", 44), font("LiberationSans-Regular.ttf", 22)
SERIF = font("LiberationSerif-Bold.ttf", 34)


class Page:
    def __init__(self, n):
        self.im = Image.new("L", (W, H), 255)
        self.d = ImageDraw.Draw(self.im)
        self.y = 150
        self.n = n
        self.d.text((140, 90), "WILLOW & PINE ACUPUNCTURE", font=SERIF, fill=20)
        self.d.text((140, 132), "214 Elm Street, Suite 3, Springfield  ·  (555) 610-2200", font=SMALL, fill=60)
        self.d.text((W - 360, 100), f"Page {n} of 2", font=SMALL, fill=60)
        self.d.line((140, 172, W - 140, 172), fill=40, width=3)
        self.y = 210

    def title(self, t):
        self.d.text((140, self.y), t, font=TITLE, fill=0)
        self.y += 80

    def section(self, t):
        self.y += 18
        self.d.rectangle((140, self.y, W - 140, self.y + 46), fill=225)
        self.d.text((156, self.y + 8), t.upper(), font=BOLD, fill=0)
        self.y += 72

    def field(self, label, value, x=140, width=None, newline=True):
        width = width or (W - 140 - x)
        self.d.text((x, self.y), label + ":", font=SANS, fill=0)
        lx = x + self.d.textlength(label + ":", font=SANS) + 14
        self.d.line((lx, self.y + 34, x + width, self.y + 34), fill=90, width=2)
        self.d.text((lx + 6, self.y - 2), value, font=MONO, fill=15)
        if newline:
            self.y += 58

    def pair(self, l1, v1, l2, v2):
        self.field(l1, v1, 140, 690, newline=False)
        self.field(l2, v2, 870)

    def para(self, label, lines):
        self.d.text((140, self.y), label + ":", font=SANS, fill=0)
        self.y += 44
        for ln in lines:
            self.d.line((160, self.y + 34, W - 140, self.y + 34), fill=150, width=1)
            self.d.text((166, self.y - 2), ln, font=MONO, fill=15)
            self.y += 48
        self.y += 10

    def boxes(self, label, items):
        """items: [(text, checked)] laid out in rows of three."""
        if label:
            self.d.text((140, self.y), label, font=SANS, fill=0)
            self.y += 48
        for i in range(0, len(items), 3):
            x = 160
            for text, on in items[i:i + 3]:
                self.d.text((x, self.y), "[X]" if on else "[ ]", font=MONO, fill=10)
                self.d.text((x + 64, self.y), text, font=SANS, fill=0)
                x += 470
            self.y += 50
        self.y += 6

    def yesno(self, q, yes):
        self.d.text((140, self.y), q, font=SANS, fill=0)
        x = W - 420
        self.d.text((x, self.y), "[X] Yes" if yes else "[ ] Yes", font=MONO, fill=10)
        self.d.text((x + 150, self.y), "[ ] No" if yes else "[X] No", font=MONO, fill=10)
        self.y += 54


def signature(d, x, y):
    """A pen signature: a few wobbly strokes (not text, so OCR ignores it)."""
    rnd = random.Random(7)
    pts = []
    for i in range(70):
        t = i / 69
        pts.append((x + t * 330 + rnd.uniform(-3, 3), y + 30 * __import__("math").sin(t * 14) * (1 - t * 0.6) + rnd.uniform(-2, 2)))
    d.line(pts, fill=30, width=4, joint="curve")
    d.line([(x + 40, y + 42), (x + 300, y + 30)], fill=40, width=3)


def scan(im, angle, seed):
    """Make a clean page look scanned: tilt, soft focus, toner noise, dust, grey paper, JPEG."""
    rnd = random.Random(seed)
    im = im.rotate(angle, resample=Image.BICUBIC, expand=False, fillcolor=255)
    im = im.filter(ImageFilter.GaussianBlur(0.7))
    noise = Image.effect_noise((W, H), 18).point(lambda v: 255 - max(0, v - 128) // 3)
    im = Image.composite(im, Image.new("L", (W, H), 0), noise.point(lambda v: 255 if v > 200 else v))
    im = im.point(lambda v: int(30 + v * 0.86))          # grey paper, faded toner
    d = ImageDraw.Draw(im)
    for _ in range(140):                                  # dust specks
        x, y, r = rnd.randrange(W), rnd.randrange(H), rnd.choice([1, 1, 1, 2, 3])
        d.ellipse((x, y, x + r, y + r), fill=rnd.randrange(40, 140))
    for i in range(26):                                   # scanner-lid shadow on the left edge
        d.line((i, 0, i, H), fill=int(60 + i * 6))
    return im


def build():
    p1 = Page(1)
    p1.title("New Patient Intake Form")
    p1.d.text((140, p1.y - 24), "Please print clearly. All information is kept confidential.", font=SMALL, fill=60)
    p1.y += 20
    p1.section("Personal information")
    p1.field("Full name", "Thomas Reed")
    p1.pair("Date of birth", "04/18/1983", "Sex", "Male")
    p1.pair("Phone", "(555) 382-1946", "Email", "t.reed83@example.com")
    p1.field("Address", "61 Willow Bend Drive, Lakeside")
    p1.field("Emergency contact", "Laura Reed (wife), (555) 382-1950")
    p1.field("Occupation", "Warehouse supervisor")
    p1.section("Reason for your visit")
    p1.para("Main concern", ["Pain in my right shoulder after lifting at the gym. It aches",
                             "deep in the joint and I can't lift my arm above my head."])
    p1.field("How long have you had it", "about 6 weeks")
    p1.field("Pain level (0-10)", "6/10")
    p1.para("What makes it better or worse", ["Worse reaching overhead and when I lie on my right side at",
                                              "night. Heat and ibuprofen help a little."])
    p1.para("Your goals for treatment", ["I would like to get back to the gym and sleep through the night."])

    p2 = Page(2)
    p2.section("Health history")
    p2.field("Current medications", "Lisinopril 10 mg daily, ibuprofen as needed")
    p2.field("Allergies", "Penicillin")
    p2.boxes("Have you ever had any of these conditions?  (mark all that apply)", [
        ("High blood pressure", True), ("Diabetes", False), ("Pacemaker", False),
        ("Asthma", True), ("Bleeding disorder", False), ("Cancer", False),
        ("Epilepsy / seizures", False), ("Hepatitis / HIV", False), ("Thyroid disorder", False)])
    p2.yesno("Do you take blood thinners (e.g. warfarin)?", False)
    p2.yesno("Are you pregnant or could you be pregnant?", False)
    p2.yesno("Have you had acupuncture before?", True)
    p2.section("About you")
    p2.field("Sleep", "Wake often when I roll onto the shoulder")
    p2.field("Energy (1-10)", "6")
    p2.field("Digestion", "Normal")
    p2.field("Stress", "High - busy season at work")
    p2.field("How do you feel about needles", "A bit nervous")
    p2.field("Exercise", "Weights 3x a week (stopped for now)")
    p2.section("Consent")
    lines = ["I understand that acupuncture involves fine needles and may cause minor",
             "bruising or soreness. I consent to assessment and treatment."]
    for ln in lines:
        p2.d.text((140, p2.y), ln, font=SANS, fill=0)
        p2.y += 40
    p2.y += 50
    p2.d.text((140, p2.y), "Signature:", font=SANS, fill=0)
    p2.d.line((290, p2.y + 34, 900, p2.y + 34), fill=90, width=2)
    signature(p2.d, 320, p2.y)
    p2.d.text((960, p2.y), "Date:", font=SANS, fill=0)
    p2.d.line((1040, p2.y + 34, W - 140, p2.y + 34), fill=90, width=2)
    p2.d.text((1050, p2.y - 2), "12/10/2026", font=MONO, fill=15)

    pages = [scan(p1.im, 0.6, 1), scan(p2.im, -0.45, 2)]
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    pages[0].save(OUT, "PDF", resolution=DPI, save_all=True, append_images=pages[1:], quality=72)
    print("Wrote", OUT, os.path.getsize(OUT) // 1024, "KB")
    return pages


if __name__ == "__main__":
    build()
