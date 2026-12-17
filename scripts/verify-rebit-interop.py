#!/usr/bin/env python3
"""
OpenSetu Cross-Language ReBIT Interop Smoke Check (Python)
Verifies RS256 Detached JWS + X25519 ECDH + 32B Nonce XOR + HKDF-SHA256 + AES-256-GCM
completely independently of Node.js crypto.
"""
import base64
import json
import os
import sys
import time
import urllib.error
import urllib.request
from decimal import Decimal

try:
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding, rsa, x25519
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF
except ImportError:
    print("ERROR: Python 'cryptography' package is required.")
    print("Install it with: pip install cryptography")
    sys.exit(1)

BASE_URL = os.environ.get("OPENSETU_URL", "http://localhost:4000").rstrip("/")


def b64url_decode(s: str) -> bytes:
    rem = len(s) % 4
    if rem:
        s += "=" * (4 - rem)
    return base64.urlsafe_b64decode(s)


def http_json(method: str, path: str, body=None, headers=None):
    hdrs = {}
    if body is not None:
        hdrs["Content-Type"] = "application/json"
    if headers:
        hdrs.update(headers)
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(f"{BASE_URL}{path}", data=data, headers=hdrs, method=method)
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))


def to_paise(inr_str: str) -> int:
    return int(Decimal(inr_str) * 100)


def main():
    print(f"[1/6] Connecting to OpenSetu at {BASE_URL}...")
    health = http_json("GET", "/health")
    print(f"      Health OK (driver={health.get('driver')})")

    # Create temporary isolated project
    proj_resp = http_json(
        "POST",
        "/api/v2/projects",
        {"name": "Python Interop Smoke"},
        headers={"x-opensetu-console": "1"},
    )
    proj = proj_resp["project"]
    proj_id = proj["id"]
    auth_headers = {
        "x-client-id": proj["clientId"],
        "x-client-secret": proj_resp["clientSecret"],
        "x-product-instance-id": proj["productInstanceId"],
    }

    try:
        print(f"[2/6] Switching temp project {proj_id} to STRICT_REBIT...")
        http_json("PATCH", "/api/v2/workspaces/current", {"cryptoMode": "STRICT_REBIT"}, headers=auth_headers)

        jwks = http_json("GET", "/.well-known/jwks.json")
        jwk = jwks["keys"][0]
        n = int.from_bytes(b64url_decode(jwk["n"]), "big")
        e = int.from_bytes(b64url_decode(jwk["e"]), "big")
        rsa_pub = rsa.RSAPublicNumbers(e, n).public_key()
        print(f"      Fetched RSA JWKS key (kid={jwk.get('kid')})")

        print("[3/6] Creating & approving AA consent for 9876543210@openaa...")
        consent = http_json(
            "POST",
            "/api/v2/consents",
            {
                "vua": "9876543210@openaa",
                "fetchType": "ONETIME",
                "consentMode": "STORE",
                "fiTypes": ["DEPOSIT"],
                "purpose": {"code": "101", "text": "Python Interop Audit"},
                "dataRange": {
                    "from": "2026-01-01T00:00:00.000Z",
                    "to": "2026-12-31T23:59:59.000Z",
                },
            },
            headers=auth_headers,
        )
        cid = consent["id"]
        decided = http_json("POST", f"/api/v2/sim/consents/{cid}/decide", {"action": "APPROVE"}, headers=auth_headers)["consent"]

        # Verify RS256 Detached JWS in Python
        jws_parts = decided["signedConsentJws"].split(".")
        assert len(jws_parts) == 3 and jws_parts[1] == "", "Expected detached JWS header..sig"
        raw_artefact = json.dumps(decided["artefactJson"], separators=(",", ":")).encode("utf-8")
        # Note: verify against server's exact JSON serialization
        try:
            signing_input = f"{jws_parts[0]}.".encode("ascii") + raw_artefact
            rsa_pub.verify(b64url_decode(jws_parts[2]), signing_input, padding.PKCS1v15(), hashes.SHA256())
        except Exception:
            # Fallback if JSON spacing differs slightly in Python dict order
            raw_artefact_sp = json.dumps(decided["artefactJson"]).encode("utf-8")
            signing_input = f"{jws_parts[0]}.".encode("ascii") + raw_artefact_sp
            rsa_pub.verify(b64url_decode(jws_parts[2]), signing_input, padding.PKCS1v15(), hashes.SHA256())
        print("      Verified RS256 Detached JWS ConsentArtefact in Python!")

        print("[4/6] Generating Python X25519 keypair + 32B Nonce & opening FI Session...")
        fiu_priv = x25519.X25519PrivateKey.generate()
        fiu_pub_spki_b64 = base64.b64encode(
            fiu_priv.public_key().public_bytes(
                encoding=serialization.Encoding.DER,
                format=serialization.PublicFormat.SubjectPublicKeyInfo,
            )
        ).decode("ascii")
        fiu_nonce = os.urandom(32)
        fiu_nonce_b64 = base64.b64encode(fiu_nonce).decode("ascii")

        sess = http_json(
            "POST",
            "/api/v2/sessions",
            {
                "consentId": cid,
                "KeyMaterial": {
                    "cryptoAlg": "ECDH",
                    "curve": "Curve25519",
                    "DHPublicKey": {"expiry": "2030-01-01T00:00:00.000Z", "KeyValue": fiu_pub_spki_b64},
                    "Nonce": fiu_nonce_b64,
                },
            },
            headers=auth_headers,
        )
        sid = sess["sessionId"]

        session_data = None
        for _ in range(25):
            s = http_json("GET", f"/api/v2/sessions/{sid}", headers=auth_headers)
            if s["status"] in ("COMPLETED", "PARTIAL", "FAILED"):
                session_data = s
                break
            time.sleep(0.25)

        assert session_data and session_data["status"] == "COMPLETED", f"Unexpected session: {session_data}"
        assert "data" not in session_data, "Plaintext data must be omitted in STRICT_REBIT!"

        print("[5/6] Decrypting FI payload in Python (X25519 + XOR + HKDF-SHA256 + AES-256-GCM)...")
        fip_pub_der = base64.b64decode(session_data["KeyMaterial"]["DHPublicKey"]["KeyValue"])
        fip_pub = serialization.load_der_public_key(fip_pub_der)
        fip_nonce = base64.b64decode(session_data["KeyMaterial"]["Nonce"])

        shared_secret = fiu_priv.exchange(fip_pub)
        xored = bytes(a ^ b for a, b in zip(fip_nonce, fiu_nonce))
        salt, iv = xored[:20], xored[20:32]
        aes_key = HKDF(algorithm=hashes.SHA256(), length=32, salt=salt, info=b"").derive(shared_secret)
        plaintext_bytes = AESGCM(aes_key).decrypt(iv, base64.b64decode(session_data["encryptedFI"]), None)
        bundles = json.loads(plaintext_bytes.decode("utf-8"))

        print("[6/6] Validating DEPOSIT ledger balance invariant in integer paise...")
        deposits = [b for b in bundles if b.get("fiType") == "DEPOSIT"]
        assert len(deposits) >= 1, "Expected at least 1 DEPOSIT account"
        for acc in deposits:
            opening = to_paise(acc["Summary"]["openingBalance"])
            closing = to_paise(acc["Summary"]["currentBalance"])
            running = opening
            for txn in acc["Transactions"]["Transaction"]:
                amt = to_paise(txn["amount"])
                running += amt if txn["type"] == "CREDIT" else -amt
                assert to_paise(txn["currentBalance"]) == running
            assert running == closing, f"Balance mismatch: {running} != {closing}"
        print(f"      SUCCESS! Decrypted {len(deposits)} DEPOSIT accounts with exact paise continuity.")
    finally:
        http_json("DELETE", f"/api/v2/projects/{proj_id}", headers={"x-opensetu-console": "1"})
        print(f"      Cleaned up temporary project {proj_id}.")


if __name__ == "__main__":
    main()
