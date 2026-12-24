#!/usr/bin/env python3
"""Deploy Drive Lab to the canonical web root without logging secrets."""

from __future__ import annotations

import argparse
import ftplib
import hashlib
import io
import json
import math
import os
import re
import secrets
import stat
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "prototype" / "drive-lab" / "dist" / "client"
ILLOBO_ARCHIVE_ROOT = ROOT / "_references" / "audio" / "tracks" / "illobo"
ILLOBO_WEB_ROOT = ILLOBO_ARCHIVE_ROOT / "web"
ILLOBO_SOURCE_MANIFEST = ILLOBO_ARCHIVE_ROOT / "web-manifest.json"
ILLOBO_ARTWORK_ROOT = ROOT / "prototype" / "drive-lab" / "public" / "artwork" / "illobo"
ILLOBO_ARTWORK_MASTERS_ROOT = ROOT / "prototype" / "drive-lab" / "artwork-masters" / "illobo"
ILLOBO_REMOTE_DIRECTORY = "illobo"
ILLOBO_PUBLIC_CATALOG = "catalog.json"
ILLOBO_PUBLIC_CATALOG_SCHEMA = "sedicivalvole.illobo-public-catalog.v1"
ILLOBO_SOURCE_MANIFEST_SCHEMA = "sedicivalvole.illobo-web-audio-manifest.v1"
ILLOBO_EXPECTED_TRACKS = 29
LEGACY_ROOT_FILE = "Default.html"
STATIC_ROOT_ENTRY = "index.html"
DYNAMIC_ROOT_ENTRY = "index.php"
DYNAMIC_STAGE_ENTRY = "index.php.stage"
DYNAMIC_NEXT_ENTRY = "index.php.next"
MACOS_METADATA_ROOT_ENTRY = ".DS_Store"
PHP_ENTRY_PREFIX = b"""<?php
declare(strict_types=1);
header('Content-Type: text/html; charset=UTF-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('Expires: 0');
header('X-Content-Type-Options: nosniff');
?>
"""
LEGACY_BUILD_FILES = {
    "index.html",
    "index-Ct5dIEVe.js",
    "index-BbWXMXk1.css",
    "luminous-axis.png",
}
LEGACY_BUILD_HASHES = {
    "index.html": "fac1ca7ebf8b7c399bbd1014cce2115b1f16390be5bdfbb5e07ca1b9d27b275e",
    "index-Ct5dIEVe.js": "70faf53413db91a70a35531cf3981f9069b00dad2c0474ce32239948771513b2",
    "index-BbWXMXk1.css": "1641693f87b78f8173d0913416c2267ccf9298e690ab1960a4ab552720785455",
    "luminous-axis.png": "36f61bf26f7c5a658bc4a4811938e64b40a3587e23cdabd19a74291cdfeadc0a",
}
LEGACY_UI_HASHES = {
    "launch-latch.png": "2a692ce1a7d3933495f1047be4449a7c168dbb1692a3724ec62a9c60b6b51c49",
    "launch-safety.png": "19533d8ce389d7342806f6090ca52b17c582adfac841bb3172ef175e29359d8c",
    "launch-vent.png": "e78d35a833b66dc5dd2cada78521db77b8e146ff820fd7366b98bc828bda0f1c",
}
RETIRED_FONT_HASHES = {
    "OFL-IBM-Plex-Mono.txt": "d741e57d5f865e294df801f96b7b5161a88b211df65887e4358d271c9fc5fb4f",
    "ibm-plex-mono-regular.ttf": "6a3412f058c7d8dfd9170c41e85ade48e5156ecb89356110ca57a0a27734af46",
    "ibm-plex-mono-semibold.ttf": "d3c38e55c78f5b0f28009fddba4834ec503278936a5986032424c9bd2d23aa46",
    "orbitron-latin-variable.woff2": "c25a9f9da5d9f3db1bf2a01474722dc9b377675b7bbab6d0dfda6902794fd1ed",
}
RETIRED_BRAND_HASHES = {
    "illobo-featured-provisional.png": "da6d5086f06dc8a38ea580f3a5c4289363c214cb8736c9e84ffa39a462946e2b",
}
# Visual library previews moved from PNG to WebP on 2026-09-24 (2ba43cd).
# The exact PNGs published with build 20260924-1430.1b20183 stay admitted
# under artwork/visuals/ during cache overlap; any other byte still fails.
RETIRED_VISUAL_PREVIEW_HASHES = {
    "acid-orchard.png": "897c63cb6de40700b50fdcb0b6ccb19ee84a245e838044e208068684f0dabb58",
    "air-atlas.png": "a3ceb02db3f7fcc7b33ad84c7035670c83b816eae26accc4a95d3d718c5a7abd",
    "aperture.png": "03e9681ed12a00ebb62d53a4e27dd70de0013a9b10a4ee299156343c7bdb58a3",
    "atlas.png": "b1660dbf929f8936a4c2036adc4bfd21922ca85afde8ca8ddf857d7a5da91fed",
    "chromatic-silk.png": "305efd443700c52bcc5534c13092914e26a6ddcb09a36bc19df4550ead679c40",
    "discover.png": "9b3b7bd1e1727ebc8032114fe2766574211bf78c8b37c095436263befd3506f6",
    "drivey.png": "c63a94f19dfd2b6376847c40108048d611ccae6deeb2a3c537b3b881eb250ba9",
    "japanese-mist.png": "1d22a5dc867c3cb1091f4652defd6d2a3cbe44090b9cd520ea15e753626b0352",
    "meridian.png": "88994a14ea02871e802786d41a04122a10d0fcc34a0b53e3a764f004c627c59b",
    "prtcl.png": "42c192a08c279a820d9492400704a3e874feb3bec544bc78a7f29dfd82d0a027",
    "stats.png": "1a7ca5497fac7c61db6f9502cc5a4f17d5cbcaead2f47b87c12af1099df44bbe",
    "vertigo.png": "e0fe15c98ed06382328267446b10ff777f92e75f4ba4bf19562e3ef7ac385a65",
    # WebP previews published until 20261224-1030.7b311ba, replaced under new names
    # because a changed file at an old address would stay in caches.
    "acid-orchard.webp": "255e48a21705afcf26ad68d51ffabb5e1676c15d8acfd58077db65601a1c09c8",
    "air-atlas.webp": "305b0d3b5023e6d713d75bad3cddf891be11945c9d7e4d1115ff8f7120c69a36",
    "aperture.webp": "1568b0c67fa0ee61caeb5099c0843ed15be6024a3db7316d83dacc40838af4ed",
    "atlas.webp": "fbdb4b04fa010922056a09a3dca9615d0d8d8bf73162cea80ba4ea9b23929cbc",
    "chromatic-silk.webp": "2ccbc51eb3f6491ab675e68506585c2c518688ea5a253e032fc94d78da9bcd78",
    "drivey.webp": "eacb4a179bb9280edb18d2feddec1e0782f85195964d8f94a81fded248d49a2e",
    "japanese-mist.webp": "82faeabbfa5727bddc23fb6e72eb621a6e86bba561268a011197dfa8dbd6d084",
    "meridian.webp": "445a5096b8e26e1dd8739a4bc5e4b75b30ecd5d2fa170eb66df10e3fc1cfa1c6",
    "prtcl.webp": "1bd35268855f95255f325a06cdf6ea2bcfd3616dd975b3304d40a47f1e1d28c0",
    "vertigo.webp": "1a2a83630c32b88146c7d438bf00890703455501ccceb84eb245a14b8ea6b902",
    # Previews first published on 2026-12-24: admitted when an older build is rolled back.
    "acid-orchard-2.webp": "e9a09f18a024ef77994138a13d3a9a3d5159e20fa54b1de2c3cd54fac7047602",
    "air-atlas-2.webp": "e5166c1fb1a7145f403be030204050149a7c00816619be504265513c8af7cb83",
    "aperture-2.webp": "23eb81f64ce47946a5b0db80410fc2db1d658fff5a0cf43c3e89e9abfc24e7b0",
    "atlas-2.webp": "ffba3dc2acec8e88ff461b6cdaf6406b86f301cd1f841689cf7a544d406dc1b1",
    "chromatic-silk-2.webp": "aaaef7a27470aa55e1e5bdbf721211f3704d928345fc8805f252d8dc39df6319",
    "drivey-2.webp": "e2cc42eabd30b9ccd60312b2ed5f0d514c26a9373dafe0170dabaa722f5e3b54",
    "japanese-mist-2.webp": "006dc14b0fb0c46c497fa814f46b18ce7cd9766982c3e354ecf37d24baf43a98",
    "meridian-2.webp": "043c1b91f702e6d5a76032441c452fa054d213048ab83f3afef9a9f24d1e510e",
    "prtcl-2.webp": "1858d87a33997d91733e150eb7c538c7056599ec090d960cb173079c60595b79",
    "vertigo-2.webp": "a23c85e0faa0e246205259bfd5be14eb77a80ba9ad766aba7a4c2c61b41ecc9a",
    "basalt.webp": "94369cbd814f54954d731b677ff16941a91ae388153a8baa96022c86347b34f7",
}
MOTION_PAIR_ENDPOINT = "motion-pair.php"
MOTION_PAIR_ENDPOINT_HASHES = {
    "58c94438661861cf165b0d37927ed141c0b008a6c9e8f18c9e8096921d87a98f",  # Remaining absolute lease for automatic direct upgrade.
    "555241ae1144dee05eead227fe7445bc22ebe5f0d9686c0701c26b7235b04a3a",  # Road outage recovery within the original absolute one-hour lease.
    "df91546ced9dc2f5853285f3aab9958c15cebcf54695d109c3154e60f95f5a31",  # Reviewed encrypted HTTPS relay; preserve legacy signaling during cache overlap.
    "19754f1ac14dc6ab82e87ef5ecd79546b3389924ca8287c4c69e1c3b157ff9df",
}

def verify_motion_pair_identity(payload: bytes) -> None:
    if hashlib.sha256(payload).hexdigest() not in MOTION_PAIR_ENDPOINT_HASHES:
        raise ValueError("motion pairing endpoint identity mismatch")


DIAGNOSTIC_ENDPOINT = "send-diagnostic.php"
SESSION_REPORT_ENDPOINT = "session-report.php"
RADAR_DATA_ENDPOINT = "radar-data.php"
RADAR_PHOTO_ENDPOINT = "radar-photo.php"
RADAR_FLIGHT_ENDPOINT = "radar-flight.php"
RADAR_FLIGHT_MARKERS = (b"sedicivalvole.radar-flight.v1", b"RADAR_EXPECTED_ORIGIN")
SESSION_REPORT_MARKERS = (b"sedicivalvole.session-report-api.v1", b"REPORT_EXPECTED_ORIGIN")
PROJECT_OWNED_REPORT_HASHES = {
    "report.php": {
        # Transparent owner-mark follow-up.
        "1e7c1688f2668d604305c8293d452666a09261c34ce29f14b1034deffa006c46",
        # Owner-supplied piston mark; exact renderer migration only.
        "996bd0096565260ce819b08f3b41b7927d96f29f238aa88f6c00c2ea0a7a58d9",
        "5e302d127453a1ea6edaef88ce5403a9afc79f48356d35351904ef96cdffd31c",
        "40e42d550e3405d76381b3c5401e8a4aea1fe5a7b4374b39b14d3b3a7dec5862",
        # September 11 reviewed chapter/map renderer; postflight still requires exact candidate bytes.
        "1a76e889994af852d98f2e3625e75ff753ced04e49c2e13db93e5f560787e8d0",
        # Reviewed infographic renderer and embedded Space Grotesk; exact candidate required after upload.
        "ffd66c01269a90b3228873fc71db994228fd9b64d88f7e6b20ee5259ff2f395b",
    },
}
DIAGNOSTIC_RECIPIENT_CONFIG = "recipient.local.php"
DIAGNOSTIC_RECIPIENT_SOURCE = (
    ROOT / "prototype" / "drive-lab" / "config" / "diagnostic-recipient.local.php"
)
DIAGNOSTIC_ENDPOINT_MARKER_SETS = (
    (b"sedicivalvole.tesla-diagnostic.v4", b"EXPECTED_ORIGIN", b"recipient.local.php"),
    (b"sedicivalvole.tesla-diagnostic.v3", b"EXPECTED_ORIGIN", b"recipient.local.php"),
    (b"sedicivalvole.tesla-diagnostic.v2", b"EXPECTED_ORIGIN", b"recipient.local.php"),
    (b"sedicivalvole.tesla-diagnostic.v2", b"EXPECTED_ORIGIN", b"DIAGNOSTIC_RECIPIENT"),
)
DIAGNOSTIC_RECIPIENT_CONFIG_MARKERS = (
    b"sedicivalvole local diagnostic recipient",
    b"return",
)
JAMENDO_CONFIG = "jamendo.local.php"
JAMENDO_CONFIG_MARKERS = (b"sedicivalvole local Jamendo configuration", b"client_id")
SOUNDTRACK_CATALOG_ENDPOINT = "soundtrack-catalog.php"
SOUNDTRACK_AUDIO_ENDPOINT = "soundtrack-audio.php"
SOUNDTRACK_API_MARKERS = {
    SOUNDTRACK_CATALOG_ENDPOINT: (b"sedicivalvole.soundtrack-catalog-api.v1", b"JAMENDO_CONFIG_FILE"),
    SOUNDTRACK_AUDIO_ENDPOINT: (b"JAMENDO_AUDIO_CONFIG_FILE", b"track_effects_not_admitted"),
}
LAB_DIRECTORY = "lab"
LAB_AUTH_CONFIG = "auth.local.php"
LAB_AUTH_CONFIG_MARKERS = (
    b"sedicivalvole local LAB authentication",
    b"password_hash_hex",
    b"session_ttl_seconds",
)
LAB_PAGE_MARKERS = (b"sedicivalvole / LAB", b"SEDICIVALVOLE_LAB_BOOT", b"labLoadConfig")
LAB_BOOTSTRAP_MARKERS = (b"LAB_EXPECTED_ORIGIN", b"labRequireAuthenticatedJson", b"auth.local.php")
LAB_SEND_MARKERS = (b"sedicivalvole.lab-mail.v1", b"labRequireCsrf", b"buildLabPresetMail")
LAB_SCORE_PROCESSOR_MARKERS = (b"AudioWorkletProcessor", b'registerProcessor("score-processor"')
# The worker that computes FRACTURE's instruments; it speaks to the page, not to the audio thread.
LAB_BAKE_WORKER_MARKERS = (b"self.postMessage", b"done: true")
LAB_ENGINE_PROCESSOR_MARKERS = (b"AudioWorkletProcessor", b'registerProcessor("sedicivalvole-engine"')
LAB_COMBUSTION_PROCESSOR_MARKERS = (b"AudioWorkletProcessor", b'registerProcessor("sedicivalvole-combustion"')
# A Dropbox conflicted copy of the October 25 index.html reached the root with
# the October 29 build. The owner authorized its exact-hash removal (November 6).
RETIRED_ROOT_HASHES = {
    "index (Netmilk Studio's conflicted copy 2026-10-29).html": "81c7ba6ff6c3172036cdf5418927882b03adf50debc50de2fe56d1093115cfc1",
}
# The October 29 build was published from a Dropbox folder and carried Dropbox
# conflicted copies of many files. The project no longer uses Dropbox. A remote
# file is admitted (and, on --publish, deleted) as such debris only when its
# name is exactly an expected file's name with this suffix before the extension,
# in the same directory. Anything else unexpected still fails closed.
DROPBOX_CONFLICT_SUFFIX = " (Netmilk Studio's conflicted copy 2026-10-29)"
DROPBOX_CONFLICTED_COPIES: list[tuple[tuple[str, ...], str]] = []


def dropbox_conflict_base(name: str) -> str | None:
    """The original name of a recognized Dropbox conflicted copy, else None."""
    stem, dot, extension = name.rpartition(".")
    if not dot or not stem.endswith(DROPBOX_CONFLICT_SUFFIX):
        return None
    return f"{stem[: -len(DROPBOX_CONFLICT_SUFFIX)]}.{extension}"


def admit_dropbox_copies(names: set[str], expected: set[str], path: tuple[str, ...]) -> set[str]:
    """Record conflicted copies of expected files and return what is left."""
    copies = {name for name in names if dropbox_conflict_base(name) in expected}
    DROPBOX_CONFLICTED_COPIES.extend((path, name) for name in sorted(copies))
    return names - copies


# Dropbox conflicted copies that the October 29 build left inside static trees,
# keyed by (tree, path inside the tree). Retired by exact hash only.
RETIRED_STATIC_HASHES = {
    ("report-support", "delivery (Netmilk Studio's conflicted copy 2026-10-29).php"): "fd1ec923974205182ac940086533f59556c8cdec4a621879ed6143a2824d577f",
    ("report-support", "report (Netmilk Studio's conflicted copy 2026-10-29).php"): "1e7c1688f2668d604305c8293d452666a09261c34ce29f14b1034deffa006c46",
    ("report-support", "report-mark (Netmilk Studio's conflicted copy 2026-10-29).png"): "b96842fb2493d07b79866d83766b3606fcdab4fd1d61f22f5d9773f7a7157d49",
    ("report-support", "report-mark-pistons (Netmilk Studio's conflicted copy 2026-10-29).png"): "0a1f65814650eedc37f08edf60cbba79881ae3bebe951cab072965c80d673093",
    ("report-support", "report-mark-pistons-transparent (Netmilk Studio's conflicted copy 2026-10-29).png"): "eb75820d588ceaba995e346d888ac6fd0b03a84767d271b98e3df25a8c1a7b3e",
}
# Files a newer release adds beside the old ones. An older build finds them on the
# server when it is published again as a rollback: admitted there by exact hash,
# never deleted. Every new file under artwork/news needs its line here.
ADDED_ARTWORK_HASHES = {
    "news/aperture.webp": "34e988fbfa181dac7d8ee65f75efa36191c4d0fab8d72c9e52ad4dee4b169790",
    "news/atlas.webp": "101fc1750bb13069ba2d42caeb286481b6827cea83112d60bd39dfb4e1ac0b27",
    "news/basalt.webp": "96d11ca78be74bdab149b0c42c4b861fd4593b02ad4341ab27cb30c2b0848d28",
    "news/brake.webp": "8957d71425184ffc650173b95ea9d7ae8ee1151e4bfc075ffe85230b5fc4d34f",
    "news/controls.webp": "d058df57672cb7feb39bb5db7d1ae25bf61c8def429e6ad214be2e95630df8ac",
    "news/engine.webp": "28c2fca044abb0339f3d738286b7460ff5d7e3d4569982dbf5d4c5e798792a92",
    "news/fracture.webp": "499bb772bbf7982899c605b39b5c29c4090b810d20fea5194736a41a60822336",
    "news/nightcast.webp": "b6823dd48af9045a6278617c4b792d36a96729079f9b5331a7555f0d23dc3030",
    "news/remote.webp": "f2f03f0ecd4a0ad6b19a57ebe4c41ef4e4ec939cb4397b578a3eeb781dc7663e",
    "news/rev.webp": "87b2ff0af556f1980aa1f8ee3e31c47c5b1c13dbe60658c6d615c69f61d05f65",
    "news/veduta.webp": "a3090a5e47d0ca29792d21e71062179fe78e5d9e0df0ac9743c8c6c44170bef7",
    "news/vertigo.webp": "ee8dfae25e8e3807b2440f927ced5d68e7cfce2abad673be0e4ef3bc920ea836",
    "play-road/nightcast.png": "b2308257a37301d5772c6408576f7466450a60d25e5b91d48c5e378cf1ad1570",
}
RETIRED_LAB_HASHES = {
    # Dropbox conflicted copy of the LAB page from the October 29 build; the owner
    # authorized its exact-hash removal (November 6).
    "index (Netmilk Studio's conflicted copy 2026-10-29).php": "40d78c4dcc59753518cfd5941fe909f407291d040499434a13bf464301bd00d3",
    "soundtrack-repeat-processor.js": "4394837a3bebf6e065cd1dabc6b43e73f302bbead98bf43af830f9df15620aad",
    "bloom-processor.js": "6561b35a7ee7c753ee858e4682894adacc7010001f073210844b93bb102f222a",
}
PRIVATE_STATIC_NAME_TOKEN = re.compile(
    r"(^|[._-])(secret|secrets|credential|credentials|private|key|keys|cert|certs|certificate|certificates)([._-]|$)",
    re.IGNORECASE,
)
PRIVATE_STATIC_EXTENSIONS = {
    ".pem",
    ".key",
    ".p12",
    ".pfx",
    ".crt",
    ".cer",
    ".der",
    ".jks",
    ".keystore",
}
PRIVATE_STATIC_DOTFILE = re.compile(
    r"^\.(docker|dockercfg|git|htpasswd|netrc|npmrc|pypirc|ssh)($|[^a-z0-9])",
    re.IGNORECASE,
)
ENV_STATIC_NAME = re.compile(r"^\.env($|[^a-z0-9])", re.IGNORECASE)
SSH_PRIVATE_KEY_NAME = re.compile(
    r"^id_(rsa|dsa|ecdsa|ed25519)($|[^a-z0-9].*)",
    re.IGNORECASE,
)
LOCAL_STATIC_NAME_TOKEN = re.compile(r"(^|[._-])local([._-]|$)", re.IGNORECASE)
STATIC_SAFETY_ERROR = "static build contains a forbidden filename or symbolic link"
REQUIRED = (
    "DEPLOY_PROTOCOL",
    "DEPLOY_HOST",
    "DEPLOY_PORT",
    "DEPLOY_USERNAME",
    "DEPLOY_PASSWORD",
    "DEPLOY_REMOTE_PATH",
)
PROJECT_OWNED_THIRD_PARTY_MARKERS = {
    "drivey/sedicivalvole.html": (
        b'import Drivey from "./js/Drivey.js"',
        b"window.__SEDICIVALVOLE_DRIVEY__",
        b"5104cdade2a3158786b05b9b0680a50e942830cf",
    ),
    "drivey/SEDICIVALVOLE-INTEGRATION.md": (
        b"# Drivey.js integration boundary",
        b"Project integration shell:",
        b"sedicivalvole.html",
        b"5104cdade2a3158786b05b9b0680a50e942830cf",
    ),
}
PROJECT_OWNED_BRAND_HASHES = {
    "illobo-featured-outline.svg": frozenset({"d713938e350118727752e7b190b3cad946452dd104f8fcab7d5716b231d3b7cd", "5e56d9476aff3f9f079650b2c409b1e4f9080313b27ed3f1ea14993f16bd4e3e"}),
    "illobo-featured-solid.svg": frozenset({"e2fec599ff690cc78d599c8941cfacb43f49d39054379e0ab9f5257b1c887ad4", "9973b53c96144d2971188d9ab71207163337e856ead11ff040008e40783626a0"}),
    "sedicivalvole-mark.svg": frozenset({
        # Previously published dark master and the selected Road Sheet light master.
        "e47522c4166f6c4f7e8e978b09b9fd2e2835f438732cf67004aede57ff0d8ace",
        "210b319522825982589907c213661720abbf7ea94d29b3a53a7fb4a7cec275e5",
    }),
}


def parse_env(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    with path.open("r", encoding="utf-8") as handle:
        for raw_line in handle:
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip()
            if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
                value = value[1:-1]
            values[key] = value
    return values


def build_lab_auth_config(password: str) -> bytes:
    """Build an upload-only PBKDF2 verifier without logging the password."""
    if len(password) < 12 or len(password) > 256:
        raise ValueError("LAB access password must contain 12 to 256 characters")
    iterations = 310_000
    salt = secrets.token_bytes(24)
    password_hash = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        iterations,
        dklen=32,
    )
    return (
        "<?php\n"
        "// sedicivalvole local LAB authentication; generated during guarded deployment.\n"
        "return [\n"
        f"    'salt_hex' => '{salt.hex()}',\n"
        f"    'password_hash_hex' => '{password_hash.hex()}',\n"
        f"    'iterations' => {iterations},\n"
        "    'session_ttl_seconds' => 28800,\n"
        "];\n"
    ).encode("utf-8")


def build_jamendo_config(client_id: str) -> bytes:
    """Build an upload-only Jamendo read API configuration without logging it."""
    normalized = client_id.strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{4,128}", normalized):
        raise ValueError("Jamendo client ID is invalid")
    return (
        "<?php\n"
        "// sedicivalvole local Jamendo configuration; generated during guarded deployment.\n"
        "return [\n"
        f"    'client_id' => '{normalized}',\n"
        "];\n"
    ).encode("utf-8")


def enter_or_create(ftp: ftplib.FTP, name: str) -> None:
    if not name or name in {".", ".."} or "/" in name or "\\" in name:
        raise ValueError("unsafe target segment")
    try:
        ftp.cwd(name)
    except ftplib.error_perm:
        ftp.mkd(name)
        ftp.cwd(name)


def safe_names(ftp: ftplib.FTP) -> set[str]:
    return {
        Path(entry.rstrip("/")).name
        for entry in ftp.nlst()
        if Path(entry.rstrip("/")).name not in {"", ".", ".."}
    }


def remote_bytes(ftp: ftplib.FTP, name: str) -> bytes:
    buffer = io.BytesIO()
    ftp.retrbinary(f"RETR {name}", buffer.write)
    return buffer.getvalue()


def is_recognized_macos_metadata(payload: bytes) -> bool:
    """Recognize a bounded Finder metadata file without admitting arbitrary data."""
    return 8 <= len(payload) <= 1024 * 1024 and payload[:8] == b"\x00\x00\x00\x01Bud1"


def remove_recognized_macos_metadata(ftp: ftplib.FTP) -> bool:
    """Remove only the exact Finder metadata filename after format verification."""
    if MACOS_METADATA_ROOT_ENTRY not in safe_names(ftp):
        return False
    if not is_recognized_macos_metadata(remote_bytes(ftp, MACOS_METADATA_ROOT_ENTRY)):
        raise ValueError("unrecognized canonical-root Finder metadata")
    ftp.delete(MACOS_METADATA_ROOT_ENTRY)
    return True


def is_recognized_project_owned_third_party_entry(
    relative_path: Path | str,
    payload: bytes,
) -> bool:
    """Recognize only the two mutable Sedici files inside the vendor tree."""
    markers = PROJECT_OWNED_THIRD_PARTY_MARKERS.get(Path(relative_path).as_posix())
    return markers is not None and all(marker in payload for marker in markers)


def is_recognized_retired_font(name: str, payload: bytes) -> bool:
    """Admit only byte-identical previous fonts during cache-overlap deploys."""
    expected_hash = RETIRED_FONT_HASHES.get(name)
    return expected_hash is not None and sha256_bytes(payload) == expected_hash


def is_recognized_retired_brand(name: str, payload: bytes) -> bool:
    """Admit only byte-identical retired brand assets during cache overlap."""
    expected_hash = RETIRED_BRAND_HASHES.get(name)
    return expected_hash is not None and sha256_bytes(payload) == expected_hash


def is_recognized_retired_illobo_artwork(
    relative_path: Path | str,
    payload: bytes,
) -> bool:
    """Admit only byte-identical PNG masters replaced by public WebP derivatives."""
    path = Path(relative_path)
    if len(path.parts) != 2 or path.parts[0] != "illobo" or path.suffix.lower() != ".png":
        return False
    master = ILLOBO_ARTWORK_MASTERS_ROOT / path.name
    derivative = ILLOBO_ARTWORK_ROOT / f"{path.stem}.webp"
    if (
        master.is_symlink()
        or not master.is_file()
        or derivative.is_symlink()
        or not derivative.is_file()
    ):
        return False
    return sha256_bytes(payload) == hashlib.sha256(master.read_bytes()).hexdigest()


def is_recognized_retired_visual_preview(
    relative_path: Path | str,
    payload: bytes,
) -> bool:
    """Admit only byte-identical published previews that the local build does not ship."""
    path = Path(relative_path)
    if len(path.parts) != 2 or path.parts[0] != "visuals":
        return False
    expected_hash = RETIRED_VISUAL_PREVIEW_HASHES.get(path.name)
    return expected_hash is not None and sha256_bytes(payload) == expected_hash


def is_recognized_project_owned_brand_entry(
    relative_path: Path | str,
    payload: bytes,
) -> bool:
    """Admit only exact reviewed project-owned brand revisions."""
    expected_hashes = PROJECT_OWNED_BRAND_HASHES.get(Path(relative_path).as_posix())
    return expected_hashes is not None and sha256_bytes(payload) in expected_hashes


def is_content_addressed_engine_audio(ftp: ftplib.FTP, name: str) -> bool:
    """An engine sound of another release: its name is the start of its own hash."""
    match = re.fullmatch(r"([0-9a-f]{16})\.(wav|svf)", name)
    return match is not None and sha256_bytes(remote_bytes(ftp, name)).startswith(match.group(1))


def is_recognized_added_artwork(ftp: ftplib.FTP, relative_path: Path) -> bool:
    """Admit artwork that a newer release added: one exact file, or the news folder of such files."""
    if relative_path.as_posix() != "news":
        expected_hash = ADDED_ARTWORK_HASHES.get(relative_path.as_posix())
        return expected_hash is not None and sha256_bytes(remote_bytes(ftp, relative_path.name)) == expected_hash
    ftp.cwd(relative_path.name)
    try:
        return all(is_recognized_added_artwork(ftp, relative_path / name) for name in safe_names(ftp))
    finally:
        ftp.cwd("..")


def verify_remote_static_tree(
    ftp: ftplib.FTP,
    local_root: Path,
    *,
    tree_name: str,
    require_complete: bool = False,
    relative_root: Path = Path(),
) -> None:
    """Verify that every existing remote static entry matches the local tree."""
    remote_names = safe_names(ftp)
    expected_names = {path.name for path in local_root.iterdir()}
    if require_complete and not expected_names.issubset(remote_names):
        raise ValueError(f"incomplete {tree_name} upload")
    if not require_complete:
        unexpected_names = remote_names - expected_names
        retired = set()
        for name in unexpected_names:
            expected_hash = RETIRED_STATIC_HASHES.get((tree_name, (relative_root / name).as_posix()))
            if expected_hash is None:
                continue
            if sha256_bytes(remote_bytes(ftp, name)) != expected_hash:
                raise ValueError(f"retired {tree_name} entry identity mismatch")
            retired.add(name)
        unexpected_names -= retired
        unexpected_names = admit_dropbox_copies(unexpected_names, expected_names, (tree_name, *relative_root.parts))
        if tree_name == "artwork":
            unexpected_names -= {
                name for name in unexpected_names
                if is_recognized_added_artwork(ftp, relative_root / name)
            }
            if relative_root == Path() and "news" in unexpected_names:
                raise ValueError("unexpected artwork entry in news")
        elif tree_name == "engine-audio":
            unexpected_names -= {
                name for name in unexpected_names
                if is_content_addressed_engine_audio(ftp, name)
            }
        recognized_overlap = (
            tree_name == "fonts"
            and all(
                is_recognized_retired_font(name, remote_bytes(ftp, name))
                for name in unexpected_names
            )
        ) or (
            tree_name == "brand"
            and all(
                is_recognized_retired_brand(name, remote_bytes(ftp, name))
                for name in unexpected_names
            )
        ) or (
            tree_name == "artwork"
            and all(
                is_recognized_retired_illobo_artwork(relative_root / name, payload)
                or is_recognized_retired_visual_preview(relative_root / name, payload)
                for name in unexpected_names
                for payload in (remote_bytes(ftp, name),)
            )
        )
        if unexpected_names and not recognized_overlap:
            # Name a conflicted copy (with its hash) so its retirement can be
            # reviewed; anything else stays unnamed. Read-only either way.
            conflicted = [
                f"{name} sha256 {sha256_bytes(remote_bytes(ftp, name))}"
                for name in sorted(unexpected_names) if "conflicted copy" in name.lower()
            ]
            raise ValueError(f"unexpected {tree_name} entry" + (f": {','.join(conflicted)}" if conflicted else ""))

    names_to_verify = expected_names if require_complete else remote_names & expected_names
    for name in names_to_verify:
        local_path = local_root / name
        relative_path = relative_root / name
        if local_path.is_dir():
            ftp.cwd(name)
            try:
                verify_remote_static_tree(
                    ftp,
                    local_path,
                    tree_name=tree_name,
                    require_complete=require_complete,
                    relative_root=relative_path,
                )
            finally:
                ftp.cwd("..")
            continue
        remote_payload = remote_bytes(ftp, name)
        local_payload = static_build_bytes(local_path)
        if sha256_bytes(remote_payload) != hashlib.sha256(local_payload).hexdigest():
            project_owned_update = (
                (
                    not require_complete
                    and tree_name == "report-support"
                    and sha256_bytes(remote_payload) in PROJECT_OWNED_REPORT_HASHES.get(relative_path.as_posix(), set())
                    and sha256_bytes(local_payload) in PROJECT_OWNED_REPORT_HASHES.get(relative_path.as_posix(), set())
                )
                or
                (
                    tree_name == "third-party"
                    and is_recognized_project_owned_third_party_entry(
                        relative_path,
                        remote_payload,
                    )
                    and is_recognized_project_owned_third_party_entry(
                        relative_path,
                        local_payload,
                    )
                )
                or (
                    tree_name == "brand"
                    and is_recognized_project_owned_brand_entry(
                        relative_path,
                        remote_payload,
                    )
                    and is_recognized_project_owned_brand_entry(
                        relative_path,
                        local_payload,
                    )
                )
            )
            if project_owned_update:
                continue
            raise ValueError(
                f"{tree_name} content mismatch at {relative_path.as_posix()}"
            )
        try:
            public_path = local_path.relative_to(BUILD).as_posix()
        except ValueError:
            continue
        verified = getattr(ftp, "_sedicivalvole_verified_static", {})
        verified[public_path] = sha256_bytes(local_payload)
        ftp._sedicivalvole_verified_static = verified


def sha256_bytes(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def illobo_archive() -> tuple[list[dict[str, object]], bytes]:
    """Validate the ignored Illobo masters and build their public metadata catalog."""
    if ILLOBO_SOURCE_MANIFEST.is_symlink() or not ILLOBO_SOURCE_MANIFEST.is_file():
        raise FileNotFoundError("Illobo source manifest is missing")
    try:
        manifest = json.loads(ILLOBO_SOURCE_MANIFEST.read_text(encoding="utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise ValueError("Illobo source manifest is invalid") from None
    tracks = manifest.get("tracks") if isinstance(manifest, dict) else None
    aggregate = manifest.get("aggregate") if isinstance(manifest, dict) else None
    if (
        manifest.get("schema") != ILLOBO_SOURCE_MANIFEST_SCHEMA
        or not isinstance(tracks, list)
        or len(tracks) != ILLOBO_EXPECTED_TRACKS
        or not isinstance(aggregate, dict)
        or aggregate.get("output_count") != ILLOBO_EXPECTED_TRACKS
        or aggregate.get("validation") != "passed"
    ):
        raise ValueError("Illobo source manifest identity mismatch")

    validated: list[dict[str, object]] = []
    public_tracks: list[dict[str, object]] = []
    seen_names: set[str] = set()
    seen_hashes: set[str] = set()
    for track in tracks:
        editorial = track.get("editorial") if isinstance(track, dict) else None
        output = track.get("output") if isinstance(track, dict) else None
        filename = editorial.get("output_filename") if isinstance(editorial, dict) else None
        title = editorial.get("title") if isinstance(editorial, dict) else None
        artist = editorial.get("artist") if isinstance(editorial, dict) else None
        digest = output.get("sha256") if isinstance(output, dict) else None
        byte_count = output.get("bytes") if isinstance(output, dict) else None
        duration = output.get("duration_seconds") if isinstance(output, dict) else None
        if (
            not isinstance(filename, str)
            or re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*\.mp3", filename) is None
            or not isinstance(title, str)
            or not title.strip()
            or artist != "Illobo"
            or not isinstance(digest, str)
            or re.fullmatch(r"[a-f0-9]{64}", digest) is None
            or type(byte_count) is not int
            or byte_count <= 0
            or type(duration) not in {int, float}
            or not math.isfinite(duration)
            or duration <= 0
            or filename in seen_names
            or digest in seen_hashes
        ):
            raise ValueError("Illobo track manifest entry is invalid")
        path = ILLOBO_WEB_ROOT / filename
        artwork_path = ILLOBO_ARTWORK_ROOT / f"{filename.removesuffix('.mp3')}.webp"
        if path.is_symlink() or not path.is_file():
            raise FileNotFoundError("Illobo web master is missing")
        if artwork_path.is_symlink() or not artwork_path.is_file():
            raise FileNotFoundError("Illobo track artwork is missing")
        if path.stat().st_size != byte_count:
            raise ValueError("Illobo web master size mismatch")
        with path.open("rb") as handle:
            local_digest = hashlib.file_digest(handle, "sha256").hexdigest()
        if local_digest != digest:
            raise ValueError("Illobo web master identity mismatch")
        seen_names.add(filename)
        seen_hashes.add(digest)
        validated.append({"path": path, "filename": filename, "bytes": byte_count, "sha256": digest})
        public_tracks.append({
            "id": filename.removesuffix(".mp3"),
            "title": title.strip(),
            "artistName": "Illobo",
            "filename": filename,
            "durationSeconds": duration,
            "bytes": byte_count,
            "sha256": digest,
        })

    public_payload = json.dumps({
        "schema": ILLOBO_PUBLIC_CATALOG_SCHEMA,
        "generatedAt": manifest.get("generated_at_utc"),
        "trackCount": len(public_tracks),
        "tracks": public_tracks,
    }, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode("utf-8") + b"\n"
    return validated, public_payload


def verify_remote_illobo(ftp: ftplib.FTP, *, full_hash: bool) -> None:
    tracks, catalog = illobo_archive()
    names = safe_names(ftp)
    expected_names = {ILLOBO_PUBLIC_CATALOG, *(str(track["filename"]) for track in tracks)}
    if names != expected_names:
        raise ValueError("Illobo remote playlist is incomplete")
    if sha256_bytes(remote_bytes(ftp, ILLOBO_PUBLIC_CATALOG)) != sha256_bytes(catalog):
        raise ValueError("Illobo remote catalog identity mismatch")
    for track in tracks:
        filename = str(track["filename"])
        if ftp.size(filename) != track["bytes"]:
            raise ValueError("Illobo remote track size mismatch")
        if full_hash and sha256_bytes(remote_bytes(ftp, filename)) != track["sha256"]:
            raise ValueError("Illobo remote track identity mismatch")
    if full_hash:
        ftp._sedicivalvole_verified_illobo = {str(track["filename"]): track["sha256"] for track in tracks}


def restore_remote_illobo(ftp: ftplib.FTP) -> int:
    """Restore only recognized published masters, staging before atomic replacement."""
    tracks, catalog = illobo_archive()
    expected = {ILLOBO_PUBLIC_CATALOG, *(str(track["filename"]) for track in tracks)}
    if safe_names(ftp) != expected or sha256_bytes(remote_bytes(ftp, ILLOBO_PUBLIC_CATALOG)) != sha256_bytes(catalog):
        raise ValueError("Illobo repair identity mismatch")
    repaired = 0
    for track in tracks:
        filename = str(track["filename"])
        if ftp.size(filename) == track["bytes"] and sha256_bytes(remote_bytes(ftp, filename)) == track["sha256"]:
            continue
        temporary = filename + ".verified-repair"
        print(f"repair_public_file=audio/{ILLOBO_REMOTE_DIRECTORY}/{filename}")
        try:
            with Path(track["path"]).open("rb") as handle:
                ftp.storbinary(f"STOR {temporary}", handle, blocksize=65536)
            if sha256_bytes(remote_bytes(ftp, temporary)) != track["sha256"]:
                raise ValueError("Illobo staged repair identity mismatch")
            ftp.rename(temporary, filename)
        finally:
            if temporary in safe_names(ftp):
                ftp.delete(temporary)
        if sha256_bytes(remote_bytes(ftp, filename)) != track["sha256"]:
            raise ValueError("Illobo repaired master identity mismatch")
        repaired += 1
    return repaired


def upload_verified_replacement(ftp: ftplib.FTP, filename: str, payload: bytes) -> None:
    """Stage a mutable bank, verify it, then replace the active file by rename."""
    temporary = filename + ".verified-upload"
    try:
        ftp.storbinary(f"STOR {temporary}", io.BytesIO(payload), blocksize=65536)
        if sha256_bytes(remote_bytes(ftp, temporary)) != sha256_bytes(payload):
            raise ValueError("staged bank identity mismatch")
        ftp.rename(temporary, filename)
    finally:
        if temporary in safe_names(ftp):
            ftp.delete(temporary)
    if sha256_bytes(remote_bytes(ftp, filename)) != sha256_bytes(payload):
        raise ValueError("installed bank identity mismatch")


def restore_remote_nightshift(ftp: ftplib.FTP) -> None:
    """Recover only a truncated prefix of the exact September 11 published bank."""
    payload = (BUILD / "audio/nightshift.svb").read_bytes()
    if len(payload) != 5504595 or sha256_bytes(payload) != "429004d664110d33e9af334f4679811a317dc4a1300c760378b7ec877c617190":
        raise ValueError("NIGHTSHIFT repair source identity mismatch")
    damaged = remote_bytes(ftp, "nightshift.svb")
    if not (8 <= len(damaged) < len(payload) and payload.startswith(damaged)):
        raise ValueError("NIGHTSHIFT repair is not a recognized truncated prefix")
    upload_verified_replacement(ftp, "nightshift.svb", payload)


def is_forbidden_static_name(name: str) -> bool:
    """Classify private-looking package names without opening their contents."""
    basename = Path(name).name.lower()
    return (
        ENV_STATIC_NAME.search(basename) is not None
        or basename == ".envrc"
        or PRIVATE_STATIC_DOTFILE.search(basename) is not None
        or SSH_PRIVATE_KEY_NAME.fullmatch(basename) is not None
        or (
            basename.endswith(".php")
            and (
                "recipient" in basename
                or LOCAL_STATIC_NAME_TOKEN.search(basename) is not None
            )
        )
        or PRIVATE_STATIC_NAME_TOKEN.search(basename) is not None
        or Path(basename).suffix in PRIVATE_STATIC_EXTENSIONS
    )


def static_build_control_root() -> Path:
    return ROOT if BUILD == ROOT or ROOT in BUILD.parents else BUILD.parent.parent


def static_build_files() -> list[Path]:
    """Return regular build files after a metadata-only, fail-closed walk."""
    build_control_root = static_build_control_root()
    candidate = BUILD
    while True:
        if candidate.is_symlink():
            raise ValueError(STATIC_SAFETY_ERROR)
        if candidate == build_control_root:
            break
        candidate = candidate.parent
    if not BUILD.is_dir():
        raise FileNotFoundError("production build is missing")

    files: list[Path] = []
    pending = [BUILD]
    while pending:
        directory = pending.pop()
        for path in directory.iterdir():
            if path.is_symlink() or is_forbidden_static_name(path.name):
                raise ValueError(STATIC_SAFETY_ERROR)
            if "conflicted copy" in path.name.lower():
                raise ValueError("Dropbox conflicted copy in the production build")
            if path.is_dir():
                pending.append(path)
            elif path.is_file():
                files.append(path)
            else:
                raise ValueError(STATIC_SAFETY_ERROR)
    return files


def open_static_build_file(path: Path):
    """Open a build file through pinned directories without following symlinks."""
    control_root = static_build_control_root()
    try:
        path.relative_to(BUILD)
        relative = path.relative_to(control_root)
    except ValueError:
        raise ValueError(STATIC_SAFETY_ERROR) from None
    if not relative.parts:
        raise ValueError(STATIC_SAFETY_ERROR)

    directory_flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    directory_descriptor: int | None = None
    file_descriptor: int | None = None
    try:
        directory_descriptor = os.open(control_root, directory_flags)
        for part in relative.parts[:-1]:
            next_descriptor = os.open(
                part,
                directory_flags,
                dir_fd=directory_descriptor,
            )
            os.close(directory_descriptor)
            directory_descriptor = next_descriptor
        file_descriptor = os.open(
            relative.parts[-1],
            os.O_RDONLY | os.O_NOFOLLOW,
            dir_fd=directory_descriptor,
        )
        if not stat.S_ISREG(os.fstat(file_descriptor).st_mode):
            raise ValueError(STATIC_SAFETY_ERROR)
        handle = os.fdopen(file_descriptor, "rb")
        file_descriptor = None
        return handle
    except (OSError, ValueError):
        raise ValueError(STATIC_SAFETY_ERROR)
    finally:
        if file_descriptor is not None:
            os.close(file_descriptor)
        if directory_descriptor is not None:
            os.close(directory_descriptor)


def static_build_bytes(path: Path) -> bytes:
    with open_static_build_file(path) as handle:
        return handle.read()


def dynamic_root_payload() -> bytes:
    static_build_files()
    return PHP_ENTRY_PREFIX + static_build_bytes(BUILD / STATIC_ROOT_ENTRY)


def static_upload_files() -> list[Path]:
    """Return publishable build files while reserving both root-entry names."""
    return sorted(
        (
            path
            for path in static_build_files()
            if path != BUILD / STATIC_ROOT_ENTRY
            and path != BUILD / DYNAMIC_ROOT_ENTRY
        ),
        key=lambda path: path.as_posix(),
    )


def verify_staged_dynamic_root(ftp: ftplib.FTP, payload: bytes) -> None:
    """Round-trip the generated entry under a non-executable temporary name."""
    try:
        ftp.storbinary(f"STOR {DYNAMIC_STAGE_ENTRY}", io.BytesIO(payload), blocksize=65536)
        if sha256_bytes(remote_bytes(ftp, DYNAMIC_STAGE_ENTRY)) != sha256_bytes(payload):
            raise ValueError("staged dynamic root upload mismatch")
    finally:
        if DYNAMIC_STAGE_ENTRY in safe_names(ftp):
            ftp.delete(DYNAMIC_STAGE_ENTRY)


def install_dynamic_root(ftp: ftplib.FTP, payload: bytes) -> None:
    """Verify a complete candidate, then atomically rename it over the live entry."""
    try:
        ftp.storbinary(f"STOR {DYNAMIC_NEXT_ENTRY}", io.BytesIO(payload), blocksize=65536)
        if sha256_bytes(remote_bytes(ftp, DYNAMIC_NEXT_ENTRY)) != sha256_bytes(payload):
            raise ValueError("dynamic root candidate mismatch")
        ftp.rename(DYNAMIC_NEXT_ENTRY, DYNAMIC_ROOT_ENTRY)
        if sha256_bytes(remote_bytes(ftp, DYNAMIC_ROOT_ENTRY)) != sha256_bytes(payload):
            raise ValueError("dynamic root upload mismatch")
    finally:
        if DYNAMIC_NEXT_ENTRY in safe_names(ftp):
            ftp.delete(DYNAMIC_NEXT_ENTRY)


def verify_completed_upload(
    ftp: ftplib.FTP,
    recipient_config: bytes,
    lab_auth_config: bytes,
    jamendo_config: bytes,
) -> None:
    """Verify every new build file before the live root entry is replaced."""
    static_build_files()
    remote_root_names = safe_names(ftp)
    for local_path in BUILD.iterdir():
        if local_path.name in {STATIC_ROOT_ENTRY, DYNAMIC_ROOT_ENTRY, "api"}:
            continue
        if local_path.is_dir():
            if local_path.name not in remote_root_names:
                raise ValueError(f"missing {local_path.name} upload")
            ftp.cwd(local_path.name)
            try:
                verify_remote_static_tree(
                    ftp,
                    local_path,
                    tree_name=local_path.name,
                    require_complete=True,
                )
            finally:
                ftp.cwd("..")
            continue
        if local_path.name not in remote_root_names:
            raise ValueError(f"missing root upload: {local_path.name}")
        if sha256_bytes(remote_bytes(ftp, local_path.name)) != hashlib.sha256(
            static_build_bytes(local_path)
        ).hexdigest():
            raise ValueError(f"root upload mismatch: {local_path.name}")

    ftp.cwd("api")
    try:
        api_names = safe_names(ftp)
        expected_api_names = {
            path.name
            for path in (BUILD / "api").iterdir()
            if path.is_file() and path.name != DIAGNOSTIC_RECIPIENT_CONFIG
        } | {DIAGNOSTIC_RECIPIENT_CONFIG, JAMENDO_CONFIG}
        if not expected_api_names.issubset(api_names):
            raise ValueError("incomplete API upload")
        for name in expected_api_names - {DIAGNOSTIC_RECIPIENT_CONFIG, JAMENDO_CONFIG}:
            local_api_file = BUILD / "api" / name
            if sha256_bytes(remote_bytes(ftp, name)) != hashlib.sha256(
                static_build_bytes(local_api_file)
            ).hexdigest():
                raise ValueError(f"API upload mismatch: {name}")
        if sha256_bytes(remote_bytes(ftp, DIAGNOSTIC_RECIPIENT_CONFIG)) != sha256_bytes(
            recipient_config
        ):
            raise ValueError("diagnostic recipient upload mismatch")
        if sha256_bytes(remote_bytes(ftp, JAMENDO_CONFIG)) != sha256_bytes(jamendo_config):
            raise ValueError("Jamendo configuration upload mismatch")
    finally:
        ftp.cwd("..")

    ftp.cwd(LAB_DIRECTORY)
    try:
        if sha256_bytes(remote_bytes(ftp, LAB_AUTH_CONFIG)) != sha256_bytes(lab_auth_config):
            raise ValueError("LAB authentication upload mismatch")
    finally:
        ftp.cwd("..")

    ftp.cwd("audio")
    try:
        ftp.cwd(ILLOBO_REMOTE_DIRECTORY)
        try:
            verify_remote_illobo(ftp, full_hash=True)
        finally:
            ftp.cwd("..")
    finally:
        ftp.cwd("..")


def is_recognized_app_entry(payload: bytes) -> bool:
    return (
        b"sedicivalvole" in payload
        and b'<div id="root"></div>' in payload
        and b"assets/index-" in payload
    )


def is_recognized_junction_bank(payload: bytes) -> bool:
    """Recognize an existing owned bank without requiring the next bank's hash."""
    if len(payload) < 13 or payload[:8] not in {b"SVJCTN01", b"SVJCTN02", b"SVJCTN03", b"SVJCTN04"}:
        return False
    manifest_length = int.from_bytes(payload[8:12], "little")
    audio_offset = 12 + manifest_length
    if manifest_length <= 0 or audio_offset >= len(payload):
        return False
    try:
        def reject_nonstandard_constant(value: str) -> None:
            raise ValueError(f"non-standard JSON constant: {value}")

        manifest = json.loads(
            payload[12:audio_offset].decode("utf-8"),
            parse_constant=reject_nonstandard_constant,
        )
    except (UnicodeDecodeError, ValueError):
        return False
    if not isinstance(manifest, dict):
        return False
    sections = manifest.get("sections")
    base_valid = (
        manifest.get("score") == "junction"
        and manifest.get("source") == "rendered-production"
        and isinstance(sections, list)
        and len(sections) >= 8
    )
    if manifest.get("format") == "sedicivalvole.music-bank.v1":
        def numeric(value: object) -> bool:
            return type(value) in {int, float} and math.isfinite(value)

        duration = manifest.get("durationSeconds")
        section_ids = [
            section.get("id") for section in sections if isinstance(section, dict)
        ]
        return (
            base_valid
            and payload[:8] == b"SVJCTN01"
            and len(sections) == 8
            and isinstance(manifest.get("mime"), str)
            and manifest["mime"].startswith("audio/")
            and numeric(manifest.get("bpm"))
            and manifest["bpm"] > 0
            and numeric(manifest.get("bars"))
            and manifest["bars"] > 0
            and numeric(manifest.get("barsPerSection"))
            and manifest["barsPerSection"] > 0
            and numeric(duration)
            and duration > 0
            and len(section_ids) == len(sections)
            and all(isinstance(section_id, str) and section_id for section_id in section_ids)
            and len(set(section_ids)) == len(section_ids)
            and all(
                "assetId" not in section
                and numeric(section.get("startSeconds"))
                and section["startSeconds"] >= 0
                and numeric(section.get("durationSeconds"))
                and section["durationSeconds"] > 0
                and section["startSeconds"] + section["durationSeconds"] <= duration + 1e-6
                for section in sections
            )
        )
    common_valid = base_valid and manifest.get("maxDecodedClips") == 6
    segmented_signatures = {
        "sedicivalvole.music-bank.v2": b"SVJCTN02",
        "sedicivalvole.music-bank.v3": b"SVJCTN03",
        "sedicivalvole.music-bank.v4": b"SVJCTN04",
    }
    if segmented_signatures.get(manifest.get("format")) != payload[:8]:
        return False
    assets = manifest.get("assets")
    if not isinstance(assets, list) or not assets:
        return False
    asset_ids = [asset.get("id") for asset in assets if isinstance(asset, dict)]
    asset_lengths = [asset.get("audioBytes") for asset in assets if isinstance(asset, dict)]
    asset_id_set = {asset_id for asset_id in asset_ids if isinstance(asset_id, str)}
    section_asset_ids = [
        section.get("assetId") for section in sections if isinstance(section, dict)
    ]
    return (
        common_valid
        and len(asset_ids) == len(assets)
        and all(isinstance(asset_id, str) and asset_id for asset_id in asset_ids)
        and len(asset_id_set) == len(asset_ids)
        and all(type(length) is int and length > 0 for length in asset_lengths)
        and len(section_asset_ids) == len(sections)
        and all(asset_id in asset_id_set for asset_id in section_asset_ids)
        and sum(asset_lengths) == len(payload) - audio_offset
    )


def is_recognized_nightshift_bank(payload: bytes) -> bool:
    """Recognize the mixed NIGHTSHIFT bank without admitting source loops."""
    if len(payload) < 13 or payload[:8] != b"SVNGHT01":
        return False
    manifest_length = int.from_bytes(payload[8:12], "little")
    audio_offset = 12 + manifest_length
    if manifest_length <= 0 or audio_offset >= len(payload):
        return False
    try:
        manifest = json.loads(
            payload[12:audio_offset].decode("utf-8"),
            parse_constant=lambda value: (_ for _ in ()).throw(ValueError(value)),
        )
    except (UnicodeDecodeError, ValueError):
        return False
    if not isinstance(manifest, dict):
        return False
    sections = manifest.get("sections")
    assets = manifest.get("assets")
    if not isinstance(sections, list) or not isinstance(assets, list):
        return False
    asset_ids = [asset.get("id") for asset in assets if isinstance(asset, dict)]
    asset_lengths = [asset.get("audioBytes") for asset in assets if isinstance(asset, dict)]
    asset_id_set = {asset_id for asset_id in asset_ids if isinstance(asset_id, str)}
    section_assets = [section.get("assetId") for section in sections if isinstance(section, dict)]
    return (
        manifest.get("format") == "sedicivalvole.music-bank.v1"
        and manifest.get("score") == "nightshift"
        and manifest.get("source") == "rendered-production"
        and manifest.get("rawSourceAssetsPublished") is False
        and manifest.get("mixing") == "single-synchronous-performance"
        and manifest.get("transitionMode") == "complete-eight-bar-boundary"
        and manifest.get("barsPerPerformance") == 8
        and manifest.get("primaryGrooves") == 1
        and manifest.get("maxDecodedClips") == 6
        and len(sections) == 18
        and len(assets) == 18
        and len(asset_ids) == len(assets)
        and len(asset_id_set) == len(assets)
        and all(isinstance(asset_id, str) and asset_id for asset_id in asset_ids)
        and all(type(length) is int and length > 0 for length in asset_lengths)
        and len(section_assets) == len(sections)
        and all(asset_id in asset_id_set for asset_id in section_assets)
        and sum(asset_lengths) == len(payload) - audio_offset
    )


def verify_remote_root(ftp: ftplib.FTP) -> set[str]:
    """Abort unless every overwrite/delete target can be identified read-only."""
    static_build_files()
    root_names = safe_names(ftp)
    allowed_root_names = {
        LEGACY_ROOT_FILE,
        "diagnostics",
        STATIC_ROOT_ENTRY,
        DYNAMIC_ROOT_ENTRY,
        DYNAMIC_STAGE_ENTRY,
        DYNAMIC_NEXT_ENTRY,
        "assets",
        "audio",
        "api",
        "artwork",
        "experiences",
        "engine-audio",
        "report-support",
        "brand",
        "fonts",
        "third-party",
        "ui",
        LAB_DIRECTORY,
        MACOS_METADATA_ROOT_ENTRY,
    } | RETIRED_ROOT_HASHES.keys()
    allowed_root_names.update(
        path.name
        for path in BUILD.iterdir()
        if path.is_file() and path.name not in {STATIC_ROOT_ENTRY, DYNAMIC_ROOT_ENTRY}
    )
    DROPBOX_CONFLICTED_COPIES.clear()
    unexpected_root_names = admit_dropbox_copies(root_names - allowed_root_names, allowed_root_names, ())
    if unexpected_root_names:
        unexpected = ",".join(sorted(unexpected_root_names))
        raise ValueError(f"unexpected canonical-root entry: {unexpected}")
    for name, expected_hash in RETIRED_ROOT_HASHES.items():
        if name in root_names and sha256_bytes(remote_bytes(ftp, name)) != expected_hash:
            raise ValueError("retired canonical-root entry identity mismatch")

    if (
        MACOS_METADATA_ROOT_ENTRY in root_names
        and not is_recognized_macos_metadata(remote_bytes(ftp, MACOS_METADATA_ROOT_ENTRY))
    ):
        raise ValueError("unrecognized canonical-root Finder metadata")

    if LEGACY_ROOT_FILE in root_names:
        default_page = remote_bytes(ftp, LEGACY_ROOT_FILE)
        if b"Awesome Site in The Making" not in default_page or b"bg_under_construction" not in default_page:
            raise ValueError("unrecognized default root page")

    current_entries: list[bytes] = []
    if STATIC_ROOT_ENTRY in root_names:
        current_entries.append(remote_bytes(ftp, STATIC_ROOT_ENTRY))
    if DYNAMIC_ROOT_ENTRY in root_names:
        current_php = remote_bytes(ftp, DYNAMIC_ROOT_ENTRY)
        if not current_php.startswith(PHP_ENTRY_PREFIX) or not is_recognized_app_entry(current_php):
            raise ValueError("unrecognized dynamic root application")
        current_entries.append(current_php)
    for temporary_entry in (DYNAMIC_STAGE_ENTRY, DYNAMIC_NEXT_ENTRY):
        if temporary_entry not in root_names:
            continue
        temporary_php = remote_bytes(ftp, temporary_entry)
        if not temporary_php.startswith(PHP_ENTRY_PREFIX) or not is_recognized_app_entry(temporary_php):
            raise ValueError("unrecognized dynamic root candidate")

    obsolete_root_assets: set[str] = set()
    if current_entries:
        for current_entry in current_entries:
            if not is_recognized_app_entry(current_entry):
                raise ValueError("unrecognized existing root application")
        current_asset_names = {
            path.name for path in (BUILD / "assets").iterdir() if path.is_file()
        }
        referenced_assets = {
            Path(match.decode("utf-8")).name
            for current_entry in current_entries
            for match in re.findall(rb"assets/[A-Za-z0-9._-]+", current_entry)
        }
        obsolete_root_assets = referenced_assets - current_asset_names

    if "assets" in root_names:
        ftp.cwd("assets")
        try:
            remote_asset_names = safe_names(ftp)
            local_assets = {path.name: path for path in (BUILD / "assets").iterdir() if path.is_file()}
            for name in remote_asset_names & local_assets.keys():
                local_hash = hashlib.sha256(static_build_bytes(local_assets[name])).hexdigest()
                if sha256_bytes(remote_bytes(ftp, name)) != local_hash:
                    raise ValueError("content-addressed asset mismatch")
        finally:
            ftp.cwd("..")

    if "api" in root_names:
        ftp.cwd("api")
        try:
            api_names = safe_names(ftp)
            if not api_names.issubset({
                DIAGNOSTIC_ENDPOINT,
                MOTION_PAIR_ENDPOINT,
                DIAGNOSTIC_RECIPIENT_CONFIG,
                JAMENDO_CONFIG,
                SOUNDTRACK_CATALOG_ENDPOINT,
                SOUNDTRACK_AUDIO_ENDPOINT,
                SESSION_REPORT_ENDPOINT,
                RADAR_FLIGHT_ENDPOINT,
                RADAR_PHOTO_ENDPOINT,
                RADAR_DATA_ENDPOINT,
            }):
                raise ValueError("unexpected API entry")
            if MOTION_PAIR_ENDPOINT in api_names:
                verify_motion_pair_identity(remote_bytes(ftp, MOTION_PAIR_ENDPOINT))
            if RADAR_DATA_ENDPOINT in api_names and not all(
                marker in remote_bytes(ftp, RADAR_DATA_ENDPOINT) for marker in (b"sedicivalvole.radar-data.v1", b"RADAR_DATA_ORIGIN")
            ):
                raise ValueError("radar data endpoint identity mismatch")
            if RADAR_PHOTO_ENDPOINT in api_names and not all(
                marker in remote_bytes(ftp, RADAR_PHOTO_ENDPOINT) for marker in (b"sedicivalvole.radar-photo.v1", b"RADAR_PHOTO_ORIGIN")
            ):
                raise ValueError("radar photo endpoint identity mismatch")
            if RADAR_FLIGHT_ENDPOINT in api_names and not all(
                marker in remote_bytes(ftp, RADAR_FLIGHT_ENDPOINT) for marker in RADAR_FLIGHT_MARKERS
            ):
                raise ValueError("radar flight endpoint identity mismatch")
            if DIAGNOSTIC_ENDPOINT in api_names:
                endpoint = remote_bytes(ftp, DIAGNOSTIC_ENDPOINT)
                if not any(
                    all(marker in endpoint for marker in marker_set)
                    for marker_set in DIAGNOSTIC_ENDPOINT_MARKER_SETS
                ):
                    raise ValueError("diagnostic endpoint identity mismatch")
            if DIAGNOSTIC_RECIPIENT_CONFIG in api_names:
                recipient_config = remote_bytes(ftp, DIAGNOSTIC_RECIPIENT_CONFIG)
                if not all(marker in recipient_config for marker in DIAGNOSTIC_RECIPIENT_CONFIG_MARKERS):
                    raise ValueError("diagnostic recipient identity mismatch")
            if JAMENDO_CONFIG in api_names:
                jamendo_config = remote_bytes(ftp, JAMENDO_CONFIG)
                if not all(marker in jamendo_config for marker in JAMENDO_CONFIG_MARKERS):
                    raise ValueError("Jamendo configuration identity mismatch")
            for name, markers in SOUNDTRACK_API_MARKERS.items():
                if name in api_names and not all(marker in remote_bytes(ftp, name) for marker in markers):
                    raise ValueError("Soundtrack API identity mismatch")
            if SESSION_REPORT_ENDPOINT in api_names and not all(
                marker in remote_bytes(ftp, SESSION_REPORT_ENDPOINT) for marker in SESSION_REPORT_MARKERS
            ):
                raise ValueError("session report API identity mismatch")
        finally:
            ftp.cwd("..")

    if LAB_DIRECTORY in root_names:
        ftp.cwd(LAB_DIRECTORY)
        try:
            lab_names = safe_names(ftp)
            admitted_lab_names = {
                "index.php",
                "bootstrap.php",
                "send.php",
                "score-processor.js",
                "bake.worker.js",
                "procedural-processor.js",
                "combustion-processor.js",
                LAB_AUTH_CONFIG,
            } | RETIRED_LAB_HASHES.keys()
            unexpected_lab_names = sorted(admit_dropbox_copies(lab_names - admitted_lab_names, admitted_lab_names, (LAB_DIRECTORY,)))
            if unexpected_lab_names:
                # A conflicted copy is reported with its hash so its exact-hash
                # retirement can be reviewed; nothing is written or deleted.
                reported = [
                    f"{name} sha256 {sha256_bytes(remote_bytes(ftp, name))}" if "conflicted copy" in name.lower() else name
                    for name in unexpected_lab_names
                ]
                raise ValueError(f"unexpected LAB entry: {','.join(reported)}")
            marker_sets = {
                "index.php": LAB_PAGE_MARKERS,
                "bootstrap.php": LAB_BOOTSTRAP_MARKERS,
                "send.php": LAB_SEND_MARKERS,
                "score-processor.js": LAB_SCORE_PROCESSOR_MARKERS,
                "bake.worker.js": LAB_BAKE_WORKER_MARKERS,
                "procedural-processor.js": LAB_ENGINE_PROCESSOR_MARKERS,
                "combustion-processor.js": LAB_COMBUSTION_PROCESSOR_MARKERS,
                LAB_AUTH_CONFIG: LAB_AUTH_CONFIG_MARKERS,
            }
            for name in lab_names:
                if name in RETIRED_LAB_HASHES:
                    if sha256_bytes(remote_bytes(ftp, name)) != RETIRED_LAB_HASHES[name]:
                        raise ValueError("retired LAB entry identity mismatch")
                    continue
                if not all(marker in remote_bytes(ftp, name) for marker in marker_sets[name]):
                    raise ValueError("LAB entry identity mismatch")
        finally:
            ftp.cwd("..")

    if "third-party" in root_names:
        ftp.cwd("third-party")
        try:
            verify_remote_static_tree(
                ftp,
                BUILD / "third-party",
                tree_name="third-party",
            )
        finally:
            ftp.cwd("..")

    if "artwork" in root_names:
        ftp.cwd("artwork")
        try:
            verify_remote_static_tree(
                ftp,
                BUILD / "artwork",
                tree_name="artwork",
            )
        finally:
            ftp.cwd("..")

    if "fonts" in root_names:
        ftp.cwd("fonts")
        try:
            verify_remote_static_tree(
                ftp,
                BUILD / "fonts",
                tree_name="fonts",
            )
        finally:
            ftp.cwd("..")

    if "experiences" in root_names:
        ftp.cwd("experiences")
        try:
            verify_remote_static_tree(
                ftp,
                BUILD / "experiences",
                tree_name="experiences",
            )
        finally:
            ftp.cwd("..")

    if "engine-audio" in root_names:
        ftp.cwd("engine-audio")
        try:
            verify_remote_static_tree(
                ftp,
                BUILD / "engine-audio",
                tree_name="engine-audio",
            )
        finally:
            ftp.cwd("..")

    if "report-support" in root_names:
        ftp.cwd("report-support")
        try:
            verify_remote_static_tree(ftp, BUILD / "report-support", tree_name="report-support")
        finally:
            ftp.cwd("..")

    if "brand" in root_names:
        ftp.cwd("brand")
        try:
            verify_remote_static_tree(
                ftp,
                BUILD / "brand",
                tree_name="brand",
            )
        finally:
            ftp.cwd("..")

    if "audio" in root_names:
        ftp.cwd("audio")
        try:
            audio_names = safe_names(ftp)
            if not audio_names.issubset({"junction.svb", "nightshift.svb", ILLOBO_REMOTE_DIRECTORY}):
                raise ValueError("unexpected audio entry")
            for bank_name, recognize, error in [
                ("junction.svb", is_recognized_junction_bank, "audio identity mismatch"),
                ("nightshift.svb", is_recognized_nightshift_bank, "NIGHTSHIFT audio identity mismatch"),
            ]:
                if bank_name not in audio_names:
                    continue
                payload = remote_bytes(ftp, bank_name)
                if not recognize(payload):
                    raise ValueError(error)
                verified = getattr(ftp, "_sedicivalvole_verified_static", {})
                verified[f"audio/{bank_name}"] = sha256_bytes(payload)
                ftp._sedicivalvole_verified_static = verified
            if ILLOBO_REMOTE_DIRECTORY in audio_names:
                ftp.cwd(ILLOBO_REMOTE_DIRECTORY)
                try:
                    verify_remote_illobo(ftp, full_hash=True)
                finally:
                    ftp.cwd("..")
        finally:
            ftp.cwd("..")

    if "ui" in root_names:
        ftp.cwd("ui")
        try:
            ui_names = safe_names(ftp)
            if not ui_names.issubset(LEGACY_UI_HASHES):
                raise ValueError("unexpected legacy UI entry")
            for name in ui_names:
                if sha256_bytes(remote_bytes(ftp, name)) != LEGACY_UI_HASHES[name]:
                    raise ValueError("legacy UI asset identity mismatch")
        finally:
            ftp.cwd("..")

    if "diagnostics" in root_names:
        ftp.cwd("diagnostics")
        try:
            diagnostic_names = safe_names(ftp)
            if not diagnostic_names.issubset({"drive-lab"}):
                raise ValueError("unexpected diagnostics entry")
            if "drive-lab" in diagnostic_names:
                ftp.cwd("drive-lab")
                try:
                    names = safe_names(ftp)
                    if not (names - {"assets"}).issubset({"index.html"}):
                        raise ValueError("unexpected legacy build entry")
                    if "index.html" in names and sha256_bytes(remote_bytes(ftp, "index.html")) != LEGACY_BUILD_HASHES["index.html"]:
                        raise ValueError("legacy index identity mismatch")
                    if "assets" in names:
                        ftp.cwd("assets")
                        try:
                            asset_names = safe_names(ftp)
                            expected_assets = set(LEGACY_BUILD_HASHES) - {"index.html"}
                            if not asset_names.issubset(expected_assets):
                                raise ValueError("unexpected legacy asset")
                            for name in asset_names:
                                if sha256_bytes(remote_bytes(ftp, name)) != LEGACY_BUILD_HASHES[name]:
                                    raise ValueError("legacy asset identity mismatch")
                        finally:
                            ftp.cwd("..")
                finally:
                    ftp.cwd("..")
        finally:
            ftp.cwd("..")
    return obsolete_root_assets


def remove_legacy_publish(ftp: ftplib.FTP) -> tuple[int, int]:
    """Remove only the exact, previously verified default and nested build files."""
    deleted_files = 0
    removed_directories = 0

    root_names = safe_names(ftp)
    if LEGACY_ROOT_FILE in root_names:
        ftp.delete(LEGACY_ROOT_FILE)
        deleted_files += 1

    if "ui" in root_names:
        ftp.cwd("ui")
        try:
            ui_names = safe_names(ftp)
            if ui_names.issubset(LEGACY_UI_HASHES):
                for name in ui_names:
                    ftp.delete(name)
                    deleted_files += 1
        finally:
            ftp.cwd("..")
        ftp.cwd("ui")
        try:
            ui_empty = not safe_names(ftp)
        finally:
            ftp.cwd("..")
        if ui_empty:
            ftp.rmd("ui")
            removed_directories += 1

    if "diagnostics" not in root_names:
        return deleted_files, removed_directories

    ftp.cwd("diagnostics")
    try:
        if "drive-lab" not in safe_names(ftp):
            return deleted_files, removed_directories
        ftp.cwd("drive-lab")
        try:
            names = safe_names(ftp)
            direct_files = names - {"assets"}
            if not direct_files.issubset(LEGACY_BUILD_FILES):
                return deleted_files, removed_directories
            if "assets" in names:
                ftp.cwd("assets")
                try:
                    asset_names = safe_names(ftp)
                    if not asset_names.issubset(LEGACY_BUILD_FILES):
                        return deleted_files, removed_directories
                    for name in asset_names:
                        ftp.delete(name)
                        deleted_files += 1
                finally:
                    ftp.cwd("..")
                ftp.rmd("assets")
                removed_directories += 1
            for name in direct_files:
                ftp.delete(name)
                deleted_files += 1
        finally:
            ftp.cwd("..")
        ftp.rmd("drive-lab")
        removed_directories += 1
    finally:
        ftp.cwd("..")

    if "diagnostics" in safe_names(ftp):
        ftp.cwd("diagnostics")
        try:
            diagnostics_empty = not safe_names(ftp)
        finally:
            ftp.cwd("..")
        if diagnostics_empty:
            ftp.rmd("diagnostics")
            removed_directories += 1
    return deleted_files, removed_directories


def remove_retired_illobo_artwork(ftp: ftplib.FTP) -> int:
    """Delete only verified PNG masters superseded by the public WebP set."""
    root_names = safe_names(ftp)
    if "artwork" not in root_names:
        return 0
    ftp.cwd("artwork")
    try:
        if "illobo" not in safe_names(ftp):
            return 0
        ftp.cwd("illobo")
        try:
            deleted = 0
            for name in sorted(safe_names(ftp)):
                if not is_recognized_retired_illobo_artwork(
                    Path("illobo") / name,
                    remote_bytes(ftp, name),
                ):
                    continue
                ftp.delete(name)
                deleted += 1
            return deleted
        finally:
            ftp.cwd("..")
    finally:
        ftp.cwd("..")


def remove_dropbox_conflicted_copies(ftp: ftplib.FTP) -> int:
    """Delete exactly the conflicted copies the read-only audit recorded."""
    deleted = 0
    for path, name in list(DROPBOX_CONFLICTED_COPIES):
        if dropbox_conflict_base(name) is None:
            raise ValueError("conflicted copy record mismatch")
        entered = 0
        try:
            for part in path:
                ftp.cwd(part)
                entered += 1
            if name in safe_names(ftp):
                ftp.delete(name)
                deleted += 1
        finally:
            for _ in range(entered):
                ftp.cwd("..")
    return deleted


def remove_retired_static_entries(ftp: ftplib.FTP) -> int:
    """Delete only exact retired files inside static trees, admitted read-only first."""
    deleted = 0
    for (tree, relative), expected_hash in RETIRED_STATIC_HASHES.items():
        parts = [tree, *Path(relative).parent.parts]
        name = Path(relative).name
        entered = 0
        try:
            for part in parts:
                if part not in safe_names(ftp):
                    break
                ftp.cwd(part)
                entered += 1
            else:
                if name in safe_names(ftp):
                    if sha256_bytes(remote_bytes(ftp, name)) != expected_hash:
                        raise ValueError("retired static entry identity mismatch")
                    ftp.delete(name)
                    deleted += 1
        finally:
            for _ in range(entered):
                ftp.cwd("..")
    return deleted


def remove_retired_root_entries(ftp: ftplib.FTP) -> int:
    """Delete only exact retired root files admitted by the read-only audit."""
    deleted = 0
    for name, expected_hash in RETIRED_ROOT_HASHES.items():
        if name not in safe_names(ftp):
            continue
        if sha256_bytes(remote_bytes(ftp, name)) != expected_hash:
            raise ValueError("retired canonical-root entry identity mismatch")
        ftp.delete(name)
        deleted += 1
    return deleted


def remove_retired_lab_assets(ftp: ftplib.FTP) -> int:
    """Delete only exact retired LAB worklets admitted by the read-only audit."""
    if LAB_DIRECTORY not in safe_names(ftp):
        return 0
    ftp.cwd(LAB_DIRECTORY)
    try:
        deleted = 0
        for name, expected_hash in RETIRED_LAB_HASHES.items():
            if name not in safe_names(ftp):
                continue
            if sha256_bytes(remote_bytes(ftp, name)) != expected_hash:
                raise ValueError("retired LAB entry identity mismatch")
            ftp.delete(name)
            deleted += 1
        return deleted
    finally:
        ftp.cwd("..")


def argument_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Verify or publish the built client at the canonical root. "
            "Publication always requires the explicit --publish flag."
        ),
    )
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument(
        "--publish",
        action="store_true",
        help="perform a real publication after all identity gates pass",
    )
    mode.add_argument(
        "--verify-only",
        action="store_true",
        help="verify configuration and remote identity without remote writes",
    )
    mode.add_argument("--repair-illobo", action="store_true", help="restore only recognized corrupted Illobo masters without activating a release")
    mode.add_argument("--repair-nightshift", action="store_true", help="restore only the recognized interrupted Nightshift prefix without activating a release")
    parser.add_argument(
        "--preserve-existing",
        action="store_true",
        help="publish without deleting the existing static entry or legacy tree",
    )
    parser.add_argument(
        "--stage-php-entry",
        action="store_true",
        help="publish and verify the PHP entry without switching the static root",
    )
    return parser


def parse_arguments(argv: list[str]) -> argparse.Namespace:
    """Parse a fail-closed deployment command without loading configuration."""
    parser = argument_parser()
    known_flags = {
        "-h",
        "--help",
        "--publish",
        "--verify-only",
        "--repair-illobo",
        "--repair-nightshift",
        "--preserve-existing",
        "--stage-php-entry",
    }
    if any(argument not in known_flags for argument in argv):
        parser.error("unsupported argument")
    if len(argv) != len(set(argv)):
        parser.error("arguments may not be repeated")
    if ("-h" in argv or "--help" in argv) and len(argv) != 1:
        parser.error("--help must be used alone")
    arguments = parser.parse_args(argv)
    if not arguments.publish and (arguments.preserve_existing or arguments.stage_php_entry):
        parser.error("--preserve-existing and --stage-php-entry require --publish")
    return arguments


def main() -> int:
    arguments = parse_arguments(sys.argv[1:])
    stage = "configuration"
    ftp: ftplib.FTP | None = None
    public_upload_path = None
    try:
        if sys.version_info < (3, 11):
            raise ValueError("Python 3.11 or newer is required")
        config = parse_env(ROOT / ".env")
        jamendo_local = parse_env(ROOT / ".env.jamendo.local")
        if any(not config.get(key) for key in REQUIRED):
            raise ValueError("missing required deploy field")
        if config["DEPLOY_PROTOCOL"].strip().lower() != "ftp":
            raise ValueError("configured protocol is not FTP")
        try:
            port = int(config["DEPLOY_PORT"])
        except (TypeError, ValueError):
            raise ValueError("configured FTP port is invalid") from None
        if port != 21:
            raise ValueError("configured FTP port is not 21")
        if not config.get("LAB_ACCESS_PASSWORD"):
            raise ValueError("LAB access password is missing")
        jamendo_client_id = (
            config.get("JAMENDO_CLIENT_ID")
            or config.get("JAMENDO_API_KEY")
            or jamendo_local.get("JAMENDO_CLIENT_ID")
            or jamendo_local.get("JAMENDO_API_KEY")
        )
        if not jamendo_client_id:
            raise ValueError("Jamendo client ID is missing")
        if not (BUILD / "index.html").is_file():
            raise FileNotFoundError("production build is missing")
        static_build_files()
        if not DIAGNOSTIC_RECIPIENT_SOURCE.is_file():
            raise FileNotFoundError("local diagnostic recipient configuration is missing")
        recipient_config = DIAGNOSTIC_RECIPIENT_SOURCE.read_bytes()
        if not all(marker in recipient_config for marker in DIAGNOSTIC_RECIPIENT_CONFIG_MARKERS):
            raise ValueError("local diagnostic recipient configuration is invalid")
        lab_auth_config = build_lab_auth_config(config["LAB_ACCESS_PASSWORD"])
        if not all(marker in lab_auth_config for marker in LAB_AUTH_CONFIG_MARKERS):
            raise ValueError("generated LAB authentication configuration is invalid")
        jamendo_config = build_jamendo_config(jamendo_client_id)
        if not all(marker in jamendo_config for marker in JAMENDO_CONFIG_MARKERS):
            raise ValueError("generated Jamendo configuration is invalid")
        illobo_tracks, illobo_catalog = illobo_archive()

        stage = "network"
        ftp = ftplib.FTP()
        ftp.connect(config["DEPLOY_HOST"], port, timeout=25)
        print("network=PASS")

        stage = "login"
        ftp.login(config["DEPLOY_USERNAME"], config["DEPLOY_PASSWORD"])
        ftp.set_pasv(True)
        print("login=PASS")

        stage = "directory"
        ftp.cwd(config["DEPLOY_REMOTE_PATH"])
        print("directory=PASS target=canonical_root")

        if arguments.repair_nightshift:
            stage = "repair_identity"
            try:
                verify_remote_root(ftp)
            except ValueError as error:
                if str(error) != "NIGHTSHIFT audio identity mismatch":
                    raise
                stage = "repair_nightshift"
                ftp.cwd("audio")
                try:
                    restore_remote_nightshift(ftp)
                finally:
                    ftp.cwd("..")
                print("nightshift_repair=PASS files=1")
                verify_remote_root(ftp)
            ftp.quit()
            ftp = None
            print("repair_verification=PASS root_activation=NONE")
            return 0

        if arguments.repair_illobo:
            stage = "repair_identity"
            try:
                verify_remote_root(ftp)
            except ValueError as error:
                if str(error) not in {"Illobo remote track size mismatch", "Illobo remote track identity mismatch"}:
                    raise
                stage = "repair_illobo"
                ftp.cwd("audio")
                ftp.cwd(ILLOBO_REMOTE_DIRECTORY)
                repaired = restore_remote_illobo(ftp)
                ftp.cwd("..")
                ftp.cwd("..")
                print(f"illobo_repair=PASS files={repaired}")
                verify_remote_root(ftp)
            ftp.quit()
            ftp = None
            print("repair_verification=PASS root_activation=NONE")
            return 0

        stage = "read_only_identity"
        obsolete_root_assets = verify_remote_root(ftp)
        print("read_only_identity=PASS root_and_legacy_targets_verified")
        print(f"dropbox_conflicted_copies={len(DROPBOX_CONFLICTED_COPIES)}")
        for path, name in DROPBOX_CONFLICTED_COPIES:
            print(f"  conflicted_copy {'/'.join((*path, name))}")
        if arguments.verify_only:
            remote_count = len(safe_names(ftp))
            ftp.quit()
            ftp = None
            print(f"remote_listing=PASS entries={remote_count}")
            print("remote_writes=NONE")
            return 0

        stage = "upload"
        stage_php_entry = arguments.stage_php_entry
        preserve_existing = arguments.preserve_existing
        php_entry = dynamic_root_payload()
        if stage_php_entry:
            verify_staged_dynamic_root(ftp, php_entry)
            remote_count = len(safe_names(ftp))
            ftp.quit()
            ftp = None
            print(f"upload=PASS files=1 bytes={len(php_entry)}")
            print("dynamic_root=PASS staged=true static_entry_removed=false")
            print("legacy_cleanup=SKIPPED staged_php_entry=true")
            print(f"remote_listing=PASS entries={remote_count}")
            print("remote_writes=STAGED_PHP_ENTRY_ONLY_REMOVED")
            return 0

        files = static_upload_files()
        uploaded_bytes = 0
        skipped_static_files = 0
        for file_index, local_file in enumerate(files, 1):
            relative = local_file.relative_to(BUILD)
            public_upload_path = relative.as_posix()
            if getattr(ftp, "_sedicivalvole_verified_static", {}).get(public_upload_path) == sha256_bytes(static_build_bytes(local_file)):
                skipped_static_files += 1
                continue
            for part in relative.parts[:-1]:
                enter_or_create(ftp, part)
            with open_static_build_file(local_file) as handle:
                local_size = os.fstat(handle.fileno()).st_size
                if relative.as_posix() in {"audio/junction.svb", "audio/nightshift.svb"}:
                    upload_verified_replacement(ftp, relative.name, handle.read())
                else:
                    ftp.storbinary(f"STOR {relative.name}", handle, blocksize=65536)
            for _ in relative.parts[:-1]:
                ftp.cwd("..")
            uploaded_bytes += local_size
            if file_index % 100 == 0:
                print(f"upload_progress=PASS files={file_index}/{len(files)}")

        public_upload_path = None
        print(f"static_unchanged=PASS skipped={skipped_static_files}")
        enter_or_create(ftp, "api")
        try:
            ftp.storbinary(
                f"STOR {DIAGNOSTIC_RECIPIENT_CONFIG}",
                io.BytesIO(recipient_config),
                blocksize=65536,
            )
            if sha256_bytes(remote_bytes(ftp, DIAGNOSTIC_RECIPIENT_CONFIG)) != sha256_bytes(
                recipient_config
            ):
                raise ValueError("diagnostic recipient upload mismatch")
            ftp.storbinary(
                f"STOR {JAMENDO_CONFIG}",
                io.BytesIO(jamendo_config),
                blocksize=65536,
            )
            if sha256_bytes(remote_bytes(ftp, JAMENDO_CONFIG)) != sha256_bytes(jamendo_config):
                raise ValueError("Jamendo configuration upload mismatch")
        finally:
            ftp.cwd("..")
        uploaded_bytes += len(recipient_config) + len(jamendo_config)

        enter_or_create(ftp, LAB_DIRECTORY)
        try:
            ftp.storbinary(
                f"STOR {LAB_AUTH_CONFIG}",
                io.BytesIO(lab_auth_config),
                blocksize=65536,
            )
            if sha256_bytes(remote_bytes(ftp, LAB_AUTH_CONFIG)) != sha256_bytes(lab_auth_config):
                raise ValueError("LAB authentication upload mismatch")
        finally:
            ftp.cwd("..")
        uploaded_bytes += len(lab_auth_config)

        uploaded_illobo_bytes = 0
        uploaded_illobo_files = 0
        enter_or_create(ftp, "audio")
        try:
            enter_or_create(ftp, ILLOBO_REMOTE_DIRECTORY)
            try:
                ftp.storbinary(
                    f"STOR {ILLOBO_PUBLIC_CATALOG}",
                    io.BytesIO(illobo_catalog),
                    blocksize=65536,
                )
                for track in illobo_tracks:
                    if (getattr(ftp, "_sedicivalvole_verified_illobo", {}).get(str(track["filename"])) == track["sha256"]
                            and ftp.size(str(track["filename"])) == track["bytes"]):
                        continue
                    public_upload_path = f"audio/{ILLOBO_REMOTE_DIRECTORY}/{track['filename']}"
                    with Path(track["path"]).open("rb") as handle:
                        ftp.storbinary(
                            f"STOR {track['filename']}",
                            handle,
                            blocksize=65536,
                        )
                    uploaded_illobo_bytes += int(track["bytes"])
                    uploaded_illobo_files += 1
            finally:
                ftp.cwd("..")
        finally:
            ftp.cwd("..")
        public_upload_path = None
        uploaded_bytes += len(illobo_catalog) + uploaded_illobo_bytes
        print(f"illobo_unchanged=PASS skipped={len(illobo_tracks) - uploaded_illobo_files}")

        retired_illobo_artwork = remove_retired_illobo_artwork(ftp)
        retired_lab_assets = remove_retired_lab_assets(ftp)
        retired_root_entries = remove_retired_root_entries(ftp)
        retired_static_entries = remove_retired_static_entries(ftp)
        removed_conflicted_copies = remove_dropbox_conflicted_copies(ftp)
        removed_macos_metadata = remove_recognized_macos_metadata(ftp)

        verify_completed_upload(ftp, recipient_config, lab_auth_config, jamendo_config)

        # The canonical entry is deliberately the final content operation. The
        # candidate is uploaded and verified under a non-executable name, then a
        # same-directory FTP rename replaces the live file as one server action.
        install_dynamic_root(ftp, php_entry)
        uploaded_bytes += len(php_entry)

        switched_entry = False
        if not stage_php_entry and not preserve_existing and STATIC_ROOT_ENTRY in safe_names(ftp):
            ftp.delete(STATIC_ROOT_ENTRY)
            switched_entry = True

        stage = "legacy_cleanup"
        if preserve_existing:
            deleted_files, removed_directories = 0, 0
        else:
            deleted_files, removed_directories = remove_legacy_publish(ftp)
        remote_count = len(safe_names(ftp))
        ftp.quit()
        ftp = None
        print(f"upload=PASS files={len(files) - skipped_static_files + 5 + uploaded_illobo_files} bytes={uploaded_bytes}")
        print(f"illobo_playlist=PASS tracks={len(illobo_tracks)} full_hash_verification=true")
        print(f"illobo_artwork_migration=PASS retired_png_files={retired_illobo_artwork}")
        print(f"lab_runtime_migration=PASS retired_worklets={retired_lab_assets}")
        print(f"root_metadata_cleanup=PASS removed={str(removed_macos_metadata).lower()}")
        print(f"root_retired_cleanup=PASS removed={retired_root_entries}")
        print(f"static_retired_cleanup=PASS removed={retired_static_entries}")
        print(f"dropbox_conflicted_cleanup=PASS removed={removed_conflicted_copies}")
        print(f"dynamic_root=PASS staged={str(stage_php_entry).lower()} static_entry_removed={str(switched_entry).lower()}")
        if preserve_existing:
            print("legacy_cleanup=SKIPPED preserve_existing=true")
        else:
            print(f"legacy_cleanup=PASS files={deleted_files} directories={removed_directories}")
        print(f"previous_assets_retained=PASS files={len(obsolete_root_assets)} cache_overlap=true")
        print(f"remote_listing=PASS entries={remote_count}")
        print(
            "remote_writes=ROOT_UPLOAD_ONLY"
            if preserve_existing
            else "remote_writes=ROOT_UPLOAD_AND_EXACT_LEGACY_CLEANUP"
        )
        return 0
    except (ValueError, FileNotFoundError) as error:
        if ftp is not None:
            try:
                ftp.close()
            except Exception:
                pass
        reason = re.sub(r"[^a-z0-9_-]+", "_", str(error).lower()).strip("_") or "validation_failed"
        print(f"{stage}=FAIL reason={reason}", file=sys.stderr)
        return 1
    except Exception as error:
        if ftp is not None:
            try:
                ftp.close()
            except Exception:
                pass
        ftp_status = str(error)[:3] if re.match(r"^\d{3}", str(error)) else "unknown"
        print(f"{stage}=FAIL sanitized_error=true error_type={type(error).__name__} ftp_status={ftp_status}", file=sys.stderr)
        if public_upload_path is not None:
            print(f"public_upload_file={public_upload_path}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
