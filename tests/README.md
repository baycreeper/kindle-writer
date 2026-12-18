# Offline tests

From the repository root using Node.js and Python 3:

```sh
node tests/frontend.js
node tests/backend-rename.js
python3 tests/installer.py
python3 tests/upgrade.py
```

The frontend harness mocks DOM, legacy and modern keyboard events, timers, local storage, and the cloud service. The backend test mocks Apps Script, Drive and locking. The installation and upgrade harnesses simulate device paths, the registry, commands, and API responses under temporary directories. They exercise built-in and standalone HTTP-server installation paths, local bridge authorization, fixed offline library navigation, and preservation of device credentials. No actual Kindle or credentials are needed. These tests do not certify real Mesquite input events, firmware behavior, Google's live service, or fresh physical installation.
