# Offline tests

From the repository root using Node.js and Python 3:

```sh
node tests/frontend.js
node tests/backend-rename.js
python3 tests/installer.py
```

The frontend harness mocks DOM, legacy and modern keyboard events, timers, local storage, and the cloud service. The backend test mocks Apps Script, Drive and locking. The installation harness simulates the Kindle paths, registry, commands, and API responses under a temporary directory (no real device or credentials needed). These tests do not certify real Mesquite input events, firmware behavior, Google's live service, or fresh physical installation.
