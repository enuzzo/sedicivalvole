import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const deployScript = new URL("../../../scripts/deploy_drive_lab_ftp.py", import.meta.url);
const junctionBank = new URL("../public/audio/junction.svb", import.meta.url);
const nightshiftBank = new URL("../public/audio/nightshift.svb", import.meta.url);

test("the deploy gate admits the report endpoint and verifies every nested renderer byte", () => {
  const program = String.raw`
import importlib.util
from pathlib import Path
import sys
import tempfile
spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
class ReadOnlyFTP:
    def __init__(self, files): self.files, self.path = files, Path()
    def nlst(self):
        prefix = '' if str(self.path) == '.' else self.path.as_posix() + '/'
        return sorted({name[len(prefix):].split('/')[0] for name in self.files if name.startswith(prefix)})
    def cwd(self, name): self.path = self.path.parent if name == '..' else self.path / name
    def retrbinary(self, command, callback): callback(self.files[(self.path / command.removeprefix('RETR ')).as_posix()])
with tempfile.TemporaryDirectory() as temporary:
    module.BUILD = Path(temporary)
    module.static_build_files = lambda: []
    files = {
        'api/session-report.php': b' '.join(module.SESSION_REPORT_MARKERS),
        'report-support/report.php': b'reviewed renderer',
        'report-support/fpdf/font/helvetica.json': b'reviewed font',
    }
    for name, payload in files.items():
        target = module.BUILD / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(payload)
    assert module.verify_remote_root(ReadOnlyFTP(files)) == set()
    for invalid in [
        {**files, 'api/session-report.php': b'unrecognized endpoint'},
        {**files, 'report-support/report.php': b'altered renderer'},
        {**files, 'report-support/fpdf/font/helvetica.json': b'altered nested font'},
        {**files, 'report-support/unknown.php': b'unreviewed code'},
    ]:
        try: module.verify_remote_root(ReadOnlyFTP(invalid))
        except ValueError: pass
        else: raise AssertionError('Unrecognized report bytes accepted')
    module.PROJECT_OWNED_REPORT_HASHES = {'report.php': {
        module.sha256_bytes(b'reviewed renderer'), module.sha256_bytes(b'previous reviewed renderer'),
    }}
    prior = {**files, 'report-support/report.php': b'previous reviewed renderer'}
    module.verify_remote_root(ReadOnlyFTP(prior))
    ftp = ReadOnlyFTP(prior)
    ftp.cwd('report-support')
    try: module.verify_remote_static_tree(ftp, module.BUILD / 'report-support', tree_name='report-support', require_complete=True)
    except ValueError: pass
    else: raise AssertionError('Previous renderer accepted as a completed upload')
    for changed in ['report-support/report.php', 'report-support/fpdf/font/helvetica.json']:
        try: module.verify_remote_root(ReadOnlyFTP({**prior, changed: b'unreviewed bytes'}))
        except ValueError: pass
        else: raise AssertionError('Unreviewed report revision accepted')
    (module.BUILD / 'report-support/report.php').write_bytes(b'unreviewed local renderer')
    try: module.verify_remote_root(ReadOnlyFTP(prior))
    except ValueError: pass
    else: raise AssertionError('Unreviewed local renderer admitted for publication')
`;
  execFileSync("python3", ["-c", program, deployScript.pathname], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});

test("the deploy gate recognizes an owned JUNCTION bank without accepting arbitrary audio", () => {
  const program = String.raw`
import importlib.util
import json
import pathlib
import re
import sys

spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
bank = pathlib.Path(sys.argv[2]).read_bytes()
assert module.is_recognized_junction_bank(bank)
assert not module.is_recognized_junction_bank(b"not-a-junction-bank")
assert not module.is_recognized_junction_bank(b"BADMAGIC" + bank[8:])
malicious = bytearray(bank)
marker = b'"maxDecodedClips":6'
at = malicious.find(marker)
assert at >= 0
malicious[at + len(marker) - 1] = ord("9")
assert not module.is_recognized_junction_bank(bytes(malicious))

missing_asset = bytearray(bank)
manifest_length = int.from_bytes(missing_asset[8:12], "little")
manifest = missing_asset[12:12 + manifest_length]
sections_at = manifest.find(b'"sections"')
reference = re.search(rb'"assetId":"([^"]+)"', manifest[sections_at:])
assert sections_at >= 0 and reference is not None
reference_at = 12 + sections_at + reference.start(1)
missing_asset[reference_at:reference_at + len(reference.group(1))] = b"x" * len(reference.group(1))
assert not module.is_recognized_junction_bank(bytes(missing_asset))

legacy_manifest = {
    "format": "sedicivalvole.music-bank.v1",
    "score": "junction",
    "source": "rendered-production",
    "mime": "audio/ogg; codecs=opus",
    "bpm": 168,
    "bars": 64,
    "barsPerSection": 8,
    "durationSeconds": 8,
    "sections": [
        {
            "id": f"section-{index}",
            "startSeconds": index,
            "durationSeconds": 1,
        }
        for index in range(8)
    ],
}
legacy_manifest_bytes = json.dumps(legacy_manifest, separators=(",", ":")).encode()
legacy_bank = b"SVJCTN01" + len(legacy_manifest_bytes).to_bytes(4, "little") + legacy_manifest_bytes + b"x"
assert module.is_recognized_junction_bank(legacy_bank)
legacy_manifest["sections"][0]["assetId"] = "missing"
legacy_manifest_bytes = json.dumps(legacy_manifest, separators=(",", ":")).encode()
legacy_bank = b"SVJCTN01" + len(legacy_manifest_bytes).to_bytes(4, "little") + legacy_manifest_bytes + b"x"
assert not module.is_recognized_junction_bank(legacy_bank)

boolean_length_manifest = {
    "format": "sedicivalvole.music-bank.v4",
    "score": "junction",
    "source": "rendered-production",
    "maxDecodedClips": 6,
    "assets": [{"id": "asset", "audioBytes": True}],
    "sections": [{"id": f"section-{index}", "assetId": "asset"} for index in range(8)],
}
boolean_manifest_bytes = json.dumps(boolean_length_manifest, separators=(",", ":")).encode()
boolean_length_bank = b"SVJCTN04" + len(boolean_manifest_bytes).to_bytes(4, "little") + boolean_manifest_bytes + b"x"
assert not module.is_recognized_junction_bank(boolean_length_bank)

for nonfinite_value, token in [
    (float("nan"), b"NaN"),
    (float("inf"), b"Infinity"),
    (float("-inf"), b"-Infinity"),
]:
    nonfinite_manifest = {
        "format": "sedicivalvole.music-bank.v4",
        "score": "junction",
        "source": "rendered-production",
        "maxDecodedClips": 6,
        "bpm": nonfinite_value,
        "assets": [{"id": "asset", "audioBytes": 1}],
        "sections": [{"id": f"section-{index}", "assetId": "asset"} for index in range(8)],
    }
    nonfinite_manifest_bytes = json.dumps(nonfinite_manifest, separators=(",", ":")).encode()
    nonfinite_bank = b"SVJCTN04" + len(nonfinite_manifest_bytes).to_bytes(4, "little") + nonfinite_manifest_bytes + b"x"
    assert token in nonfinite_manifest_bytes
    assert not module.is_recognized_junction_bank(nonfinite_bank)
assert module.LEGACY_UI_HASHES == {
    "launch-latch.png": "2a692ce1a7d3933495f1047be4449a7c168dbb1692a3724ec62a9c60b6b51c49",
    "launch-safety.png": "19533d8ce389d7342806f6090ca52b17c582adfac841bb3172ef175e29359d8c",
    "launch-vent.png": "e78d35a833b66dc5dd2cada78521db77b8e146ff820fd7366b98bc828bda0f1c",
}
`;
  execFileSync("python3", [
    "-c",
    program,
    deployScript.pathname,
    junctionBank.pathname,
  ], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});

test("the deploy gate recognizes only the mixed NIGHTSHIFT production bank", () => {
  const program = String.raw`
import importlib.util
import pathlib
import sys

spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
bank = pathlib.Path(sys.argv[2]).read_bytes()
assert module.is_recognized_nightshift_bank(bank)
assert not module.is_recognized_nightshift_bank(b"not-nightshift")
wrong_magic = b"BADMAGIC" + bank[8:]
assert not module.is_recognized_nightshift_bank(wrong_magic)
manifest_length = int.from_bytes(bank[8:12], "little")
manifest = bytearray(bank[12:12 + manifest_length])
marker = b'"rawSourceAssetsPublished":false'
at = manifest.find(marker)
assert at >= 0
manifest[at + len(marker) - 5:at + len(marker)] = b"true "
mutated = bank[:12] + bytes(manifest) + bank[12 + manifest_length:]
assert not module.is_recognized_nightshift_bank(mutated)
`;
  execFileSync("python3", [
    "-c",
    program,
    deployScript.pathname,
    nightshiftBank.pathname,
  ], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});

test("the deploy gate admits only the byte-identical retired repeat worklet", () => {
  const source = readFileSync(deployScript, "utf8");
  assert.match(source, /RETIRED_LAB_HASHES = \{/);
  assert.match(source, /"soundtrack-repeat-processor\.js": "4394837a3bebf6e065cd1dabc6b43e73f302bbead98bf43af830f9df15620aad"/);
  assert.match(source, /sha256_bytes\(remote_bytes\(ftp, name\)\) != RETIRED_LAB_HASHES\[name\]/);
  assert.match(source, /raise ValueError\("retired LAB entry identity mismatch"\)/);
});

test("the deploy gate removes only bounded Finder metadata from the canonical root", () => {
  const program = String.raw`
import importlib.util
import sys

spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

assert module.is_recognized_macos_metadata(b"\x00\x00\x00\x01Bud1payload")
assert not module.is_recognized_macos_metadata(b"not finder metadata")
assert not module.is_recognized_macos_metadata(b"\x00\x00\x00\x01Bud1" + b"x" * (1024 * 1024))
`;
  execFileSync("python3", ["-c", program, deployScript.pathname], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });

  const source = readFileSync(deployScript, "utf8");
  assert.match(source, /MACOS_METADATA_ROOT_ENTRY = "\.DS_Store"/);
  assert.match(source, /root_metadata_cleanup=PASS removed=/);
});

test("the deploy gate verifies the packaged font tree explicitly", () => {
  const source = readFileSync(deployScript, "utf8");

  assert.match(source, /"fonts",\n\s+"third-party"/);
  assert.match(source, /if "fonts" in root_names:/);
  assert.match(source, /BUILD \/ "fonts",\n\s+tree_name="fonts"/);
});

test("the deploy gate admits only byte-identical retired fonts during cache overlap", () => {
  const program = String.raw`
import importlib.util
import sys

spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

assert module.RETIRED_FONT_HASHES == {
    "OFL-IBM-Plex-Mono.txt": "d741e57d5f865e294df801f96b7b5161a88b211df65887e4358d271c9fc5fb4f",
    "ibm-plex-mono-regular.ttf": "6a3412f058c7d8dfd9170c41e85ade48e5156ecb89356110ca57a0a27734af46",
    "ibm-plex-mono-semibold.ttf": "d3c38e55c78f5b0f28009fddba4834ec503278936a5986032424c9bd2d23aa46",
    "orbitron-latin-variable.woff2": "c25a9f9da5d9f3db1bf2a01474722dc9b377675b7bbab6d0dfda6902794fd1ed",
}

module.RETIRED_FONT_HASHES = {"old.ttf": module.sha256_bytes(b"retired")}
assert module.is_recognized_retired_font("old.ttf", b"retired")
assert not module.is_recognized_retired_font("old.ttf", b"retired-mutated")

assert not module.is_recognized_retired_font("unknown-font.ttf", b"font")
`;
  execFileSync("python3", [
    "-c",
    program,
    deployScript.pathname,
  ], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});

test("the deploy gate verifies the selected brand tree explicitly", () => {
  const source = readFileSync(deployScript, "utf8");

  assert.match(source, /"brand",\n\s+"fonts"/);
  assert.match(source, /if "brand" in root_names:/);
  assert.match(source, /BUILD \/ "brand",\n\s+tree_name="brand"/);
  assert.match(source, /tree_name == "brand"/);

  const program = String.raw`
import importlib.util
import sys

spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

new_master = bytes.fromhex(sys.argv[2])
assert module.PROJECT_OWNED_BRAND_HASHES["sedicivalvole-mark.svg"] == frozenset({
    "e47522c4166f6c4f7e8e978b09b9fd2e2835f438732cf67004aede57ff0d8ace",
    "210b319522825982589907c213661720abbf7ea94d29b3a53a7fb4a7cec275e5",
})
assert module.is_recognized_project_owned_brand_entry(
    "sedicivalvole-mark.svg", new_master
)
assert not module.is_recognized_project_owned_brand_entry(
    "sedicivalvole-mark.svg", b"arbitrary brand payload"
)
assert not module.is_recognized_project_owned_brand_entry(
    "product-icon-512.png", new_master
)
assert module.RETIRED_BRAND_HASHES == {
    "illobo-featured-provisional.png": "da6d5086f06dc8a38ea580f3a5c4289363c214cb8736c9e84ffa39a462946e2b",
}
module.RETIRED_BRAND_HASHES = {"old.png": module.sha256_bytes(b"retired")}
assert module.is_recognized_retired_brand("old.png", b"retired")
assert not module.is_recognized_retired_brand("old.png", b"mutated")
assert not module.is_recognized_retired_brand("unknown.png", new_master)
`;
  const newMaster = readFileSync(
    new URL("../public/brand/sedicivalvole-mark.svg", import.meta.url),
  );
  execFileSync("python3", [
    "-c",
    program,
    deployScript.pathname,
    newMaster.toString("hex"),
  ], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});

test("the artwork gate admits only the exact published visual previews", () => {
  const program = String.raw`
import importlib.util
import sys
from pathlib import Path
import tempfile

spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

# 12 PNGs, 10 replaced WebPs, and the 11 previews first published on 2026-12-24.
names = list(module.RETIRED_VISUAL_PREVIEW_HASHES)
assert (sum(n.endswith(".png") for n in names), len(names)) == (12, 33)
for name in names:
    shipped = Path(sys.argv[1]).parent.parent / "prototype/drive-lab/public/artwork/visuals" / name
    if shipped.exists():
        assert module.is_recognized_retired_visual_preview(f"visuals/{name}", shipped.read_bytes()), name
module.RETIRED_VISUAL_PREVIEW_HASHES = {"aperture.png": module.sha256_bytes(b"old-preview")}
assert module.is_recognized_retired_visual_preview("visuals/aperture.png", b"old-preview")
assert not module.is_recognized_retired_visual_preview("visuals/aperture.png", b"altered")
assert not module.is_recognized_retired_visual_preview("visuals/unknown.png", b"old-preview")
assert not module.is_recognized_retired_visual_preview("illobo/aperture.png", b"old-preview")
assert not module.is_recognized_retired_visual_preview("aperture.png", b"old-preview")

class ReadOnlyFTP:
    def __init__(self, files): self.files = files
    def nlst(self): return list(self.files)
    def retrbinary(self, command, callback): callback(self.files[command.removeprefix("RETR ")])

with tempfile.TemporaryDirectory() as temporary:
    module.BUILD = Path(temporary)
    root = module.BUILD / "artwork" / "visuals"
    root.mkdir(parents=True)
    (root / "aperture.webp").write_bytes(b"new-preview")
    module.verify_remote_static_tree(
        ReadOnlyFTP({"aperture.webp": b"new-preview", "aperture.png": b"old-preview"}),
        root, tree_name="artwork", relative_root=Path("visuals"),
    )
    for extra in [{"aperture.png": b"altered"}, {"vertigo.png": b"old-preview"}]:
        try:
            module.verify_remote_static_tree(
                ReadOnlyFTP({"aperture.webp": b"new-preview", **extra}),
                root, tree_name="artwork", relative_root=Path("visuals"),
            )
        except ValueError:
            pass
        else:
            raise AssertionError("Unrecognized retired preview accepted")
`;
  execFileSync("python3", ["-c", program, deployScript.pathname], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});

test("third-party upgrades are limited to recognized project-owned Drivey bridge files", () => {
  const source = readFileSync(deployScript, "utf8");
  assert.match(source, /tree_name == "third-party"/);
  assert.match(source, /relative_path,\n\s+remote_payload/);
  assert.match(source, /relative_path,\n\s+local_payload/);

  const program = String.raw`
import importlib.util
import pathlib
import sys

spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

shell = b'''import Drivey from "./js/Drivey.js";
window.__SEDICIVALVOLE_DRIVEY__ = Object.freeze({
  upstreamCommit: "5104cdade2a3158786b05b9b0680a50e942830cf",
});'''
boundary = b'''# Drivey.js integration boundary
- Project integration shell: sedicivalvole.html
- Imported commit: 5104cdade2a3158786b05b9b0680a50e942830cf'''

assert module.is_recognized_project_owned_third_party_entry(
    "drivey/sedicivalvole.html", shell
)
assert module.is_recognized_project_owned_third_party_entry(
    pathlib.Path("drivey/SEDICIVALVOLE-INTEGRATION.md"), boundary
)
assert not module.is_recognized_project_owned_third_party_entry(
    "drivey/js/Drivey.js", shell
)
assert not module.is_recognized_project_owned_third_party_entry(
    "drivey/sedicivalvole.html", b"arbitrary remote content"
)
`;
  execFileSync("python3", ["-c", program, deployScript.pathname], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});

test("FTP publication sources the local recipient outside every Vite-served tree", () => {
  const program = String.raw`
import importlib.util
import sys

spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

expected = module.ROOT / "prototype" / "drive-lab" / "config" / "diagnostic-recipient.local.php"
assert module.DIAGNOSTIC_RECIPIENT_SOURCE == expected
assert module.DIAGNOSTIC_RECIPIENT_SOURCE != module.BUILD / "api" / "recipient.local.php"
assert (module.ROOT / "prototype" / "drive-lab" / "public") not in module.DIAGNOSTIC_RECIPIENT_SOURCE.parents
assert module.BUILD not in module.DIAGNOSTIC_RECIPIENT_SOURCE.parents
`;

  execFileSync("python3", ["-c", program, deployScript.pathname], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});

test("the recipient example cannot direct operators back into the public tree", () => {
  const example = readFileSync(
    new URL("../config/diagnostic-recipient.local.php.example", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(example, /public\/api/i);
  assert.match(example, /config\/diagnostic-recipient\.local\.php/);
  assert.match(example, /outside public\/ and dist\//);
});

test("static uploads never overwrite the reserved root entries", () => {
  const program = String.raw`
import importlib.util
import pathlib
import sys
import tempfile

spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

with tempfile.TemporaryDirectory() as directory:
    root = pathlib.Path(directory)
    module.BUILD = root
    (root / "assets").mkdir()
    (root / "api").mkdir()
    (root / "index.html").write_text("reserved", encoding="utf-8")
    (root / "index.php").write_text("reserved", encoding="utf-8")
    (root / "assets" / "index.html").write_text("nested", encoding="utf-8")
    (root / "assets" / "app.js").write_text("asset", encoding="utf-8")
    relative = [path.relative_to(root).as_posix() for path in module.static_upload_files()]
    assert relative == ["assets/app.js", "assets/index.html"]
`;

  execFileSync("python3", ["-c", program, deployScript.pathname], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});

test("FTP publication rejects private filenames and symbolic links without reading them", () => {
  const program = String.raw`
import importlib.util
import pathlib
import sys
import tempfile

spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

for safe_name in ("send-diagnostic.php", "keyboard.js", "localization.php", ".gitignore"):
    assert not module.is_forbidden_static_name(safe_name)

for relative in (
    ".env",
    ".env.production",
    ".env-local",
    ".envrc",
    ".htpasswd",
    ".npmrc",
    ".npmrc.backup",
    "id_ed25519",
    "id_ed25519.backup",
    "id_ed25519~",
    ".ssh/config",
    ".docker/config.json",
    "api/recipient.local.php",
    "api/diagnostic-recipient.private.php",
    "config/client-secret.json",
    "config/server.pem",
):
    with tempfile.TemporaryDirectory() as directory:
        root = pathlib.Path(directory)
        module.BUILD = root
        candidate = root / relative
        candidate.parent.mkdir(parents=True, exist_ok=True)
        candidate.write_text("harmless fixture", encoding="utf-8")
        try:
            module.static_upload_files()
        except ValueError as error:
            assert str(error) == module.STATIC_SAFETY_ERROR
        else:
            raise AssertionError(f"accepted forbidden static name: {relative}")

with tempfile.TemporaryDirectory() as directory:
    root = pathlib.Path(directory)
    module.BUILD = root
    target = root / "harmless-target.txt"
    target.write_text("harmless fixture", encoding="utf-8")
    (root / "asset-link.txt").symlink_to(target)
    try:
        module.static_upload_files()
    except ValueError as error:
        assert str(error) == module.STATIC_SAFETY_ERROR
    else:
        raise AssertionError("accepted symbolic link in static build")

with tempfile.TemporaryDirectory() as directory:
    root = pathlib.Path(directory)
    real_dist = root / "real-dist"
    (real_dist / "client").mkdir(parents=True)
    (real_dist / "client" / "index.html").write_text("harmless fixture", encoding="utf-8")
    linked_dist = root / "dist"
    linked_dist.symlink_to(real_dist, target_is_directory=True)
    module.BUILD = linked_dist / "client"
    try:
        module.static_upload_files()
    except ValueError as error:
        assert str(error) == module.STATIC_SAFETY_ERROR
    else:
        raise AssertionError("accepted symbolic link as static build parent")

with tempfile.TemporaryDirectory() as directory:
    root = pathlib.Path(directory)
    module.BUILD = root
    candidate = root / "index.html"
    candidate.write_text("harmless fixture", encoding="utf-8")
    module.static_upload_files()
    target = root.parent / f"{root.name}-target.txt"
    target.write_text("harmless fixture", encoding="utf-8")
    candidate.unlink()
    candidate.symlink_to(target)
    try:
        module.open_static_build_file(candidate)
    except ValueError as error:
        assert str(error) == module.STATIC_SAFETY_ERROR
    else:
        raise AssertionError("followed a file symlink introduced after validation")
    target.unlink()

with tempfile.TemporaryDirectory() as directory:
    root = pathlib.Path(directory)
    module.BUILD = root
    assets = root / "assets"
    assets.mkdir()
    candidate = assets / "app.js"
    candidate.write_text("harmless fixture", encoding="utf-8")
    module.static_upload_files()
    real_assets = root / "assets-real"
    assets.rename(real_assets)
    assets.symlink_to(real_assets, target_is_directory=True)
    try:
        module.open_static_build_file(assets / "app.js")
    except ValueError as error:
        assert str(error) == module.STATIC_SAFETY_ERROR
    else:
        raise AssertionError("followed a directory symlink introduced after validation")
`;

  execFileSync("python3", ["-c", program, deployScript.pathname], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});

test("PHP staging round-trips a non-executable candidate without replacing index.php", () => {
  const program = String.raw`
import importlib.util
import io
import sys

spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class FakeFtp:
    def __init__(self):
        self.files = {}
        self.commands = []

    def storbinary(self, command, handle, blocksize=65536):
        self.commands.append(command)
        self.files[command.removeprefix("STOR ")] = handle.read()

    def retrbinary(self, command, callback):
        self.commands.append(command)
        callback(self.files[command.removeprefix("RETR ")])

    def nlst(self):
        return list(self.files)

    def delete(self, name):
        self.commands.append(f"DELE {name}")
        del self.files[name]

ftp = FakeFtp()
module.verify_staged_dynamic_root(ftp, b"generated entry")
assert "STOR index.php" not in ftp.commands
assert ftp.commands == [
    "STOR index.php.stage",
    "RETR index.php.stage",
    "DELE index.php.stage",
]
assert ftp.files == {}
`;

  execFileSync("python3", ["-c", program, deployScript.pathname], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});

test("normal publication verifies the complete build before replacing the live PHP entry", () => {
  const source = readFileSync(deployScript, "utf8");
  const completedGateAt = source.lastIndexOf("verify_completed_upload(ftp, recipient_config, lab_auth_config, jamendo_config)");
  const liveEntryWriteAt = source.lastIndexOf("install_dynamic_root(ftp, php_entry)");
  assert.ok(completedGateAt >= 0);
  assert.ok(liveEntryWriteAt > completedGateAt);
  assert.doesNotMatch(source, /STOR \{DYNAMIC_ROOT_ENTRY\}/);
  assert.match(source, /require_complete=True/);
  assert.match(source, /if require_complete and not expected_names\.issubset\(remote_names\)/);
  assert.match(source, /"artwork",/);
  assert.match(source, /BUILD \/ "artwork"/);
  assert.match(source, /expected_api_names = \{/);
});

test("the artwork migration admits and removes only exact retired Illobo PNG masters", () => {
  const program = String.raw`
import importlib.util
import pathlib
import sys
import tempfile

spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

with tempfile.TemporaryDirectory() as directory:
    root = pathlib.Path(directory)
    module.ILLOBO_ARTWORK_MASTERS_ROOT = root / "masters"
    module.ILLOBO_ARTWORK_ROOT = root / "public"
    module.ILLOBO_ARTWORK_MASTERS_ROOT.mkdir()
    module.ILLOBO_ARTWORK_ROOT.mkdir()
    (module.ILLOBO_ARTWORK_MASTERS_ROOT / "track.png").write_bytes(b"reviewed png master")
    (module.ILLOBO_ARTWORK_ROOT / "track.webp").write_bytes(b"optimized webp")

    assert module.is_recognized_retired_illobo_artwork(
        pathlib.Path("illobo/track.png"),
        b"reviewed png master",
    )
    assert not module.is_recognized_retired_illobo_artwork(
        pathlib.Path("illobo/track.png"),
        b"changed remote payload",
    )
    assert not module.is_recognized_retired_illobo_artwork(
        pathlib.Path("other/track.png"),
        b"reviewed png master",
    )
`;

  execFileSync("python3", ["-c", program, deployScript.pathname], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });

  const source = readFileSync(deployScript, "utf8");
  const removeAt = source.lastIndexOf("retired_illobo_artwork = remove_retired_illobo_artwork(ftp)");
  const verifyAt = source.lastIndexOf("verify_completed_upload(ftp, recipient_config, lab_auth_config, jamendo_config)");
  assert.ok(removeAt >= 0);
  assert.ok(verifyAt > removeAt);
  assert.match(source, /illobo_artwork_migration=PASS retired_png_files=/);
});

test("the live PHP entry is installed only by verified same-directory rename", () => {
  const program = String.raw`
import importlib.util
import sys

spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class FakeFtp:
    def __init__(self):
        self.files = {"index.php": b"previous"}
        self.commands = []

    def storbinary(self, command, handle, blocksize=65536):
        self.commands.append(command)
        self.files[command.removeprefix("STOR ")] = handle.read()

    def retrbinary(self, command, callback):
        self.commands.append(command)
        callback(self.files[command.removeprefix("RETR ")])

    def rename(self, source, target):
        self.commands.append(f"RNFR/RNTO {source} {target}")
        self.files[target] = self.files.pop(source)

    def nlst(self):
        return list(self.files)

    def delete(self, name):
        self.commands.append(f"DELE {name}")
        del self.files[name]

ftp = FakeFtp()
module.install_dynamic_root(ftp, b"complete next entry")
assert ftp.files == {"index.php": b"complete next entry"}
assert "STOR index.php" not in ftp.commands
assert ftp.commands == [
    "STOR index.php.next",
    "RETR index.php.next",
    "RNFR/RNTO index.php.next index.php",
    "RETR index.php",
]
`;

  execFileSync("python3", ["-c", program, deployScript.pathname], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});

test("deployment modes are explicit and operational flags require publication", () => {
  const program = String.raw`
import importlib.util
import contextlib
import io
import sys

spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

publish = module.parse_arguments(["--publish"])
assert publish.publish
assert not publish.verify_only
assert not publish.preserve_existing
assert not publish.stage_php_entry

preserved = module.parse_arguments(["--publish", "--preserve-existing"])
assert preserved.publish and preserved.preserve_existing

staged = module.parse_arguments(["--stage-php-entry", "--publish"])
assert staged.publish and staged.stage_php_entry

combined = module.parse_arguments([
    "--publish",
    "--preserve-existing",
    "--stage-php-entry",
])
assert combined.publish and combined.preserve_existing and combined.stage_php_entry

verified = module.parse_arguments(["--verify-only"])
assert verified.verify_only
assert not verified.publish

for rejected in (
    [],
    ["--unknown"],
    ["--help", "--unknown"],
    ["--help", "--publish"],
    ["--publish", "--publish"],
    ["--preserve-existing"],
    ["--stage-php-entry"],
    ["--verify-only", "--preserve-existing"],
    ["--verify-only", "--stage-php-entry"],
    ["--verify-only", "--publish"],
):
    with contextlib.redirect_stderr(io.StringIO()):
        try:
            module.parse_arguments(rejected)
        except SystemExit as error:
            assert error.code == 2
        else:
            raise AssertionError(f"accepted unsafe deployment arguments: {rejected}")
`;

  execFileSync("python3", ["-c", program, deployScript.pathname], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});

test("an invalid configured FTP port never appears in deployment output", () => {
  const program = String.raw`
import contextlib
import importlib.util
import io
import sys

spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

sentinel = "SHOULD_NOT_LEAK_94f51"
module.parse_env = lambda path: {
    "DEPLOY_PROTOCOL": "ftp",
    "DEPLOY_HOST": "fixture",
    "DEPLOY_PORT": sentinel,
    "DEPLOY_USERNAME": "fixture",
    "DEPLOY_PASSWORD": "fixture",
    "DEPLOY_REMOTE_PATH": "fixture",
}
sys.argv = [sys.argv[1], "--verify-only"]
stderr = io.StringIO()
with contextlib.redirect_stderr(stderr):
    exit_code = module.main()
output = stderr.getvalue()
assert exit_code == 1
assert output.strip() == "configuration=FAIL reason=configured_ftp_port_is_invalid"
assert sentinel.lower() not in output.lower()
`;

  execFileSync("python3", ["-c", program, deployScript.pathname], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});

test("invalid deployment CLI invocations stop before configuration is loaded", () => {
  const environment = { ...process.env, PYTHONDONTWRITEBYTECODE: "1" };
  const rejectedCommands = [
    [],
    ["--unknown"],
    ["--help", "--unknown"],
    ["--help", "--publish"],
    ["--publish", "--publish"],
    ["--preserve-existing"],
    ["--verify-only", "--stage-php-entry"],
    ["--verify-only", "--publish"],
  ];

  for (const arguments_ of rejectedCommands) {
    const result = spawnSync("python3", [deployScript.pathname, ...arguments_], {
      encoding: "utf8",
      env: environment,
    });
    assert.equal(result.status, 2, `unsafe arguments should fail: ${arguments_.join(" ")}`);
    assert.match(result.stderr, /usage:/);
    assert.doesNotMatch(result.stdout + result.stderr, /configuration=(?:PASS|FAIL)/);
  }

  const help = spawnSync("python3", [deployScript.pathname, "--help"], {
    encoding: "utf8",
    env: environment,
  });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--publish/);
  assert.doesNotMatch(help.stdout + help.stderr, /configuration=(?:PASS|FAIL)/);
});

test("diagnostic deployment admits the published v3 predecessor while retaining identity markers", () => {
  const program = String.raw`
import importlib.util
import pathlib
import sys
spec = importlib.util.spec_from_file_location("deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
def admitted(payload):
    return any(all(marker in payload for marker in markers)
               for markers in module.DIAGNOSTIC_ENDPOINT_MARKER_SETS)
current = pathlib.Path(sys.argv[2]).read_bytes()
assert admitted(current)
predecessor = current.replace(b"sedicivalvole.tesla-diagnostic.v4", b"sedicivalvole.tesla-diagnostic.v3")
assert admitted(predecessor)
assert not admitted(predecessor.replace(b"EXPECTED_ORIGIN", b"UNKNOWN_ORIGIN"))
assert not admitted(predecessor.replace(b"recipient.local.php", b"unknown.php"))
assert not admitted(predecessor.replace(b"sedicivalvole.tesla-diagnostic.v3", b"unrelated.schema.v3"))
`;
  execFileSync("python3", ["-c", program, deployScript.pathname,
    new URL("../public/api/send-diagnostic.php", import.meta.url).pathname], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});

test("curated preview identity admits exact bytes and rejects unknown or altered files", () => {
  const source = readFileSync(deployScript, "utf8");
  assert.match(source, /if "experiences" in root_names:/);
  assert.match(source, /BUILD \/ "experiences",\n\s+tree_name="experiences"/);
  const program = String.raw`
import importlib.util
from pathlib import Path
import sys
import tempfile
spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
class ReadOnlyFTP:
    def __init__(self, files): self.files = files
    def nlst(self): return list(self.files)
    def retrbinary(self, command, callback): callback(self.files[command.removeprefix("RETR ")])
with tempfile.TemporaryDirectory() as temporary:
    module.BUILD = Path(temporary)
    root = module.BUILD / "experiences"
    root.mkdir()
    (root / "night-glass.png").write_bytes(b"reviewed-preview")
    module.verify_remote_static_tree(ReadOnlyFTP({"night-glass.png": b"reviewed-preview"}), root, tree_name="experiences")
    for files in [{"night-glass.png": b"altered"}, {"unknown.png": b"reviewed-preview"}]:
        try:
            module.verify_remote_static_tree(ReadOnlyFTP(files), root, tree_name="experiences")
        except ValueError:
            pass
        else:
            raise AssertionError("Unrecognized preview accepted")
`;
  execFileSync("python3", ["-c", program, deployScript.pathname], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});

test("deployment rejects an old Python before loading any configuration", () => {
  const program = String.raw`
import importlib.util, sys, io, contextlib
spec = importlib.util.spec_from_file_location("deploy", sys.argv[1])
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
sys.argv = ['deploy', '--verify-only']; sys.version_info = (3, 9, 6)
def forbidden(*args): raise AssertionError('configuration must not be read')
m.parse_env = forbidden
output = io.StringIO()
with contextlib.redirect_stderr(output): result = m.main()
assert result == 1
assert output.getvalue().strip() == 'configuration=FAIL reason=python_3_11_or_newer_is_required'
`;
  execFileSync('python3', ['-c', program, deployScript.pathname]);
});

test('Illobo repair stages verified bytes, preserves good masters and rejects foreign files', () => {
  const program = String.raw`
import importlib.util,sys,tempfile,hashlib
from pathlib import Path
spec=importlib.util.spec_from_file_location('deploy',sys.argv[1]);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class FTP:
    def __init__(self,broken=False): self.files={m.ILLOBO_PUBLIC_CATALOG:b'catalog','one.mp3':b'bad','two.mp3':b'two'};self.stores=[];self.broken=broken
    def nlst(self): return list(self.files)
    def size(self,name): return len(self.files[name])
    def retrbinary(self,cmd,callback): callback(self.files[cmd[5:]])
    def storbinary(self,cmd,handle,**kwargs):
        name=cmd[5:];self.stores.append(name);self.files[name]=b'corrupt' if self.broken else handle.read()
    def rename(self,a,b): self.files[b]=self.files.pop(a)
    def delete(self,name): del self.files[name]
with tempfile.TemporaryDirectory() as folder:
    tracks=[]
    for name,data in [('one.mp3',b'one'),('two.mp3',b'two')]:
        path=Path(folder)/name;path.write_bytes(data);tracks.append({'filename':name,'path':path,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()})
    m.illobo_archive=lambda:(tracks,b'catalog')
    ftp=FTP();assert m.restore_remote_illobo(ftp)==1;assert ftp.files['one.mp3']==b'one';assert ftp.stores==['one.mp3.verified-repair']
    m.verify_remote_illobo(ftp,full_hash=True);assert ftp._sedicivalvole_verified_illobo['two.mp3']==tracks[1]['sha256']
    ftp=FTP(True)
    try: m.restore_remote_illobo(ftp);raise AssertionError('bad staged bytes admitted')
    except ValueError: pass
    assert ftp.files['one.mp3']==b'bad';assert 'one.mp3.verified-repair' not in ftp.files
    ftp=FTP();ftp.files['foreign.mp3']=b'unknown'
    try: m.restore_remote_illobo(ftp);raise AssertionError('foreign file admitted')
    except ValueError: pass
    assert ftp.stores==[]
assert m.parse_arguments(['--repair-illobo']).repair_illobo
`;
  execFileSync('python3', ['-c', program, deployScript.pathname], {encoding:'utf8'});
});

test('static reuse admits only complete byte-identical files verified in the current FTP session', () => {
  const program = String.raw`
import importlib.util,sys,tempfile,hashlib
from pathlib import Path
spec=importlib.util.spec_from_file_location('deploy',sys.argv[1]);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class FTP:
    def __init__(self,data): self.data=data
    def nlst(self): return ['shape.svg']
    def retrbinary(self,cmd,callback): callback(self.data)
with tempfile.TemporaryDirectory() as folder:
    m.BUILD=Path(folder);root=m.BUILD/'third-party';root.mkdir();(root/'shape.svg').write_bytes(b'verified artwork')
    ftp=FTP(b'verified artwork');m.verify_remote_static_tree(ftp,root,tree_name='third-party')
    assert ftp._sedicivalvole_verified_static=={'third-party/shape.svg':hashlib.sha256(b'verified artwork').hexdigest()}
    bad=FTP(b'truncated')
    try: m.verify_remote_static_tree(bad,root,tree_name='third-party');raise AssertionError('bad bytes admitted')
    except ValueError: pass
    assert not getattr(bad,'_sedicivalvole_verified_static',{})
`;
  execFileSync('python3',['-c',program,deployScript.pathname],{encoding:'utf8'});
});

test("mutable bank staging preserves active bytes on interruption and admits only exact truncated recovery", () => {
  const program = String.raw`
import importlib.util
from pathlib import Path
import sys
spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
bank = Path(sys.argv[2]).read_bytes()
module.BUILD = Path(sys.argv[2]).parent.parent
class BankFTP:
    def __init__(self, payload, fail=None): self.files = {'nightshift.svb': payload}; self.fail = fail; self.writes = []
    def nlst(self): return list(self.files)
    def retrbinary(self, command, callback): callback(self.files[command.removeprefix('RETR ')])
    def storbinary(self, command, stream, blocksize):
        name = command.removeprefix('STOR '); self.writes.append(name); data = stream.read()
        self.files[name] = data[:100] if self.fail else data
        if self.fail == 'interrupt': raise KeyboardInterrupt()
    def rename(self, source, target): self.files[target] = self.files.pop(source)
    def delete(self, name): del self.files[name]
for failure in ['interrupt', 'corrupt']:
    ftp = BankFTP(b'active original', failure)
    try: module.upload_verified_replacement(ftp, 'nightshift.svb', bank)
    except (KeyboardInterrupt, ValueError): pass
    else: raise AssertionError('Partial stage accepted')
    assert ftp.files == {'nightshift.svb': b'active original'}
ftp = BankFTP(bank[:65536]); module.restore_remote_nightshift(ftp)
assert ftp.files == {'nightshift.svb': bank}
assert ftp.writes == ['nightshift.svb.verified-upload']
for bad in [b'', b'unknown prefix', bank[:-1] + b'x', bank + b'extra']:
    ftp = BankFTP(bad)
    try: module.restore_remote_nightshift(ftp)
    except ValueError: pass
    else: raise AssertionError('Unrecognized damage admitted')
    assert ftp.writes == []
assert module.parse_arguments(['--repair-nightshift']).repair_nightshift
`;
  execFileSync("python3", ["-c", program, deployScript.pathname, nightshiftBank.pathname], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});

test("an older build can be published over a newer one: the files it does not know are admitted by identity", () => {
  const program = String.raw`
import importlib.util, sys, tempfile
from pathlib import Path
spec = importlib.util.spec_from_file_location("sedicivalvole_deploy", sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
public = Path(sys.argv[2])
news = sorted(path.relative_to(public / 'artwork').as_posix() for path in (public / 'artwork/news').iterdir())
assert news and all(name in module.ADDED_ARTWORK_HASHES for name in news), 'artwork/news file without its line in ADDED_ARTWORK_HASHES'
class ReadOnlyFTP:
    def __init__(self, files): self.files, self.path = files, Path()
    def nlst(self):
        prefix = '' if str(self.path) == '.' else self.path.as_posix() + '/'
        return sorted({name[len(prefix):].split('/')[0] for name in self.files if name.startswith(prefix)})
    def cwd(self, name): self.path = self.path.parent if name == '..' else self.path / name
    def retrbinary(self, command, callback): callback(self.files[(self.path / command.removeprefix('RETR ')).as_posix()])
with tempfile.TemporaryDirectory() as temporary:
    old = Path(temporary)
    for tree, kept in (('artwork', 'play-road/fracture.png'), ('engine-audio', None)):
        kept = kept or sorted(path.name for path in (public / tree).iterdir())[0]
        (old / tree / kept).parent.mkdir(parents=True, exist_ok=True)
        (old / tree / kept).write_bytes((public / tree / kept).read_bytes())
        added = [kept] + ([*news, 'play-road/nightcast.png'] if tree == 'artwork' else [path.name for path in (public / tree).iterdir() if len(path.stem) == 16])
        files = {name: (public / tree / name).read_bytes() for name in added}
        module.BUILD = old
        module.verify_remote_static_tree(ReadOnlyFTP(files), old / tree, tree_name=tree)
        assert not any((tree, name) in module.RETIRED_STATIC_HASHES for name in added), 'a published file must not be listed for deletion'
        for name in added[1:]:
            try: module.verify_remote_static_tree(ReadOnlyFTP({**files, name: b'altered'}), old / tree, tree_name=tree)
            except ValueError: pass
            else: raise AssertionError('altered file admitted: ' + name)
        for stranger in ('news/unknown.webp', 'unknown.wav', '0123456789abcdef.php'):
            try: module.verify_remote_static_tree(ReadOnlyFTP({**files, stranger: b'unknown'}), old / tree, tree_name=tree)
            except ValueError: pass
            else: raise AssertionError('unknown file admitted: ' + stranger)
`;
  execFileSync("python3", ["-c", program, deployScript.pathname, new URL("../public", import.meta.url).pathname], {
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
});
