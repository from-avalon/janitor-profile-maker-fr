#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
Build the preview page from a saved JanitorAI character page.

    python tools/build_preview.py path/to/character-page.mhtml

Save a character page in Chrome with "Save page as -> Webpage, Single File"
(.mhtml) and run this on it. It writes:

    preview/page.html    the page's body, scripts removed, stylesheet links
                         pointed at janitor.css, images pointed at assets/
    preview/janitor.css  every stylesheet the page loaded, in page order
    preview/assets/*     the images the page used

The capture is someone's real page, so the build scrubs what identifies them:
the creator's profile links, the signed-in user's avatar, the persona name and
the character definition text. The bot's name, avatar and creator handle are
overwritten at runtime by preview/frame.js from the bio's "Bot info", and the
owner-only parts of the page (Delete/Edit, the publish switches, analytics) are
removed there too, so the preview is a visitor's view.
"""

import email
import hashlib
import os
import re
import sys
from email import policy

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "preview")

# A 340 KB CJK webfont stylesheet: not needed to judge an English bio.
SKIP_CSS = ("fonts.googleapis.com/css2?family=Noto+Sans+SC",)

EXT = {"image/webp": "webp", "image/png": "png", "image/svg+xml": "svg",
       "image/jpeg": "jpg", "image/gif": "gif"}


def main(src):
    msg = email.message_from_binary_file(open(src, "rb"), policy=policy.default)
    html = None
    css = {}      # Content-Location or cid -> text
    images = {}   # Content-Location -> local file name
    os.makedirs(os.path.join(OUT, "assets"), exist_ok=True)

    for part in msg.walk():
        if part.is_multipart():
            continue
        ctype = part.get_content_type()
        loc = part.get("Content-Location", "") or ""
        cid = (part.get("Content-ID", "") or "").strip("<>")
        data = part.get_payload(decode=True) or b""
        if ctype == "text/html" and html is None:
            html = data.decode("utf-8", "replace")
        elif ctype == "text/css":
            text = data.decode("utf-8", "replace")
            if loc:
                css[loc] = text
            if cid:
                css["cid:" + cid] = text
        elif ctype in EXT and loc:
            name = hashlib.sha1(loc.encode()).hexdigest()[:12] + "." + EXT[ctype]
            with open(os.path.join(OUT, "assets", name), "wb") as fh:
                fh.write(data)
            images[loc] = name

    if html is None:
        sys.exit("no HTML part in %s" % src)

    head, body = html.split("<body", 1)
    body = "<body" + body

    # Stylesheets in the order the page linked them.
    sheets = []
    for href in re.findall(r'<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"', head):
        href = href.replace("&amp;", "&")
        if any(s in href for s in SKIP_CSS):
            continue
        text = css.get(href)
        if text is None:
            print("  missing stylesheet:", href[:90])
            continue
        sheets.append("/* " + href[:120] + " */\n" + text.replace('@charset "utf-8";', ""))
    with open(os.path.join(OUT, "janitor.css"), "w", encoding="utf-8") as fh:
        fh.write('@charset "utf-8";\n' + "\n".join(sheets))

    # Body: no scripts, nothing that phones home, local images.
    body = re.sub(r"<script\b.*?</script>", "", body, flags=re.S | re.I)
    body = re.sub(r"<noscript\b.*?</noscript>", "", body, flags=re.S | re.I)
    body = re.sub(r"<iframe\b.*?</iframe>", "", body, flags=re.S | re.I)
    body = re.sub(r'<link rel="preload"[^>]*>', "", body)
    for loc, name in images.items():
        body = body.replace(loc.replace("&", "&amp;"), "assets/" + name)
        body = body.replace(loc, "assets/" + name)

    # Scrub the capture's owner. Profile links lose their address, the
    # signed-in avatar becomes the Janitor logo, the persona and definition
    # text go.
    body = re.sub(r'href="https://janitorai\.com/profiles/[^"]*"', 'href="#"', body)
    title = re.search(r"<title>([^<]*)</title>", head)
    if title and title.group(1).strip():
        name = title.group(1).strip()
        body = body.replace(">" + name + "<", ">Your bot<").replace("Chat with " + name, "Chat with Your bot")
    body = re.sub(r'<img src="[^"]*"( class="chakra-avatar__img)',
                  r'<img src="assets/avatar.svg"\1', body)
    body = re.sub(r'(<img[^>]*class="avatar-image"[^>]*src=")[^"]*"', r'\1assets/avatar.svg"', body)
    body = re.sub(r'(<img alt=")[^"]*(" fetchpriority)', r"\1Bot\2", body)
    body = re.sub(r'(color: var\(--text-accent-second\);">)@[^<]*', r"\1@creator", body)
    body = re.sub(r'(<p class="_triggerName_[^"]*">)[^<]*(</p>)', r"\1You\2", body)
    body = re.sub(r'(<div class="_characterInfoMarkdownContainer_[^"]*">).*?(</div>)',
                  r"\1\2", body, flags=re.S)

    # Drop the images the scrubbing left unused (the owner's avatars).
    for loc, name in images.items():
        if "assets/" + name not in body:
            os.remove(os.path.join(OUT, "assets", name))

    attrs = re.search(r"<html([^>]*)>", head)
    page = ("<!DOCTYPE html>\n<html%s>\n<head>\n<meta charset=\"utf-8\">\n"
            "<title>Preview</title>\n"
            "<link rel=\"stylesheet\" href=\"janitor.css\">\n"
            "<link rel=\"stylesheet\" href=\"frame.css\">\n"
            "</head>\n%s" % (attrs.group(1) if attrs else "", body))
    page = page.replace("</body>", '<script src="frame.js"></script>\n</body>')
    with open(os.path.join(OUT, "page.html"), "w", encoding="utf-8") as fh:
        fh.write(page)

    print("page.html   %6d KB" % (len(page) // 1024))
    print("janitor.css %6d KB, %d sheets" % (sum(len(s) for s in sheets) // 1024, len(sheets)))
    print("assets      %d images" % len(images))


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
