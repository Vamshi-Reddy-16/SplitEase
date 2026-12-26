# SplitEase security boundary

The versioned API requires an authenticated server-side session when `AUTH_REQUIRED` is enabled. Session cookies contain random opaque bearer values; MongoDB stores only SHA-256 token hashes. Passwords use versioned `scrypt$v2` hashes with `N=32768`, `r=8`, `p=1`, and a 64 MiB memory ceiling. The verifier remains compatible with the previous `scrypt$N=16384,r=8,p=1` format for controlled rotation.

State-changing requests require the session CSRF token. Groups are scoped by stable group IDs and membership records. Legacy group and expense documents without proven ownership are not returned by authenticated versioned routes. Invitations store token hashes and expire server-side.

The fixture assistant is read-only. Receipt extraction creates a draft and cannot directly write financial records. Live Gemini execution is disabled unless `SPLITEASE_GEMINI_API_KEY` is explicitly configured.

Remaining security work includes full role administration, authenticated browser workflow coverage, receipt review-to-ledger approval, production CSP review, and an independent security assessment.
