"""Test a release upgrade against temporary Kindle paths and SQLite."""
from pathlib import Path
import os, shutil, sqlite3, subprocess, sys, tempfile

SRC = Path(__file__).resolve().parent.parent
for mode, expected in [('U','ULR'),('ULR','ULR'),('UD','UDLR'),(None,'ULR'),('invalid',None),('wrong-app',None),('incomplete',None)]:
    with tempfile.TemporaryDirectory(prefix='kw-upgrade-') as d:
        p=Path(d); release=p/'release'; shutil.copytree(SRC,release)
        root=p/'writer'; app=root/'illusion/KindleWriter'; app.mkdir(parents=True)
        for name in ['index.html','style.css','script.js','config.xml','bridge-config.js']:
            (app/name).write_text('kindle-writer-v3-cache' if name=='script.js' else 'old-'+name)
        old_bridge='Unauthorized local request\nold bridge\n'
        private={'config':'API_URL="https://script.google.com/macros/s/fixture/exec"\nAPI_TOKEN="fixture-only-token-0000000000000000000000"\n','bridge.key':'test-key','start-bridge.sh':'old-start','busybox-writer':'old-helper'}
        for name, value in private.items(): (root/name).write_text(value)
        (root/'bridge-api').write_text(old_bridge)
        if mode=='incomplete': (root/'install.incomplete').touch()
        db=p/'registry.db'; con=sqlite3.connect(db)
        con.executescript("CREATE TABLE handlerIds(handlerId TEXT PRIMARY KEY); CREATE TABLE properties(handlerId TEXT,name TEXT,value TEXT,PRIMARY KEY(handlerId,name)); INSERT INTO handlerIds VALUES('com.kindle.writer'); INSERT INTO properties VALUES('other','command','sentinel');")
        command='/usr/bin/mesquite -l com.kindle.writer -c file://'+str(app)+'/'
        con.execute('INSERT INTO properties VALUES(?,?,?)',('com.kindle.writer','command','wrong' if mode=='wrong-app' else command))
        if mode is not None: con.execute('INSERT INTO properties VALUES(?,?,?)',('com.kindle.writer','supportedOrientation',mode if mode not in ('wrong-app','incomplete') else 'U'))
        con.commit();con.close()
        b=p/'bin';b.mkdir()
        (b/'id').write_text('#!/bin/sh\necho 0\n')
        (b/'sqlite3').write_text(f"""#!{sys.executable}
import sys,sqlite3
con=sqlite3.connect(sys.argv[1])
sql=sys.argv[2] if len(sys.argv)>2 else sys.stdin.read()
if sql.startswith('.backup '):
    out=sqlite3.connect(sql.split("'")[1]);con.backup(out);out.close()
elif sql.lstrip().startswith('SELECT'):
    for row in con.execute(sql):print('|'.join(str(v) for v in row))
else:con.executescript(sql.replace('.bail on',''))
con.close()
""")
        for f in b.iterdir():f.chmod(0o700)
        update=release/'update.sh'
        update.write_text(update.read_text().replace('ROOT="/mnt/us/kindle-writer"','ROOT="'+str(root)+'"').replace('DB="/var/local/appreg.db"','DB="'+str(db)+'"').replace('/var/local/kindle-writer-update-appreg-',str(p/'backup-')))
        env=dict(os.environ,PATH=str(b)+os.pathsep+os.environ['PATH'])
        result=subprocess.run(['sh',str(update),'--upgrade'],env=env,text=True,capture_output=True)
        assert (result.returncode==0)==bool(expected),(mode,result.stdout,result.stderr)
        for name,value in private.items():assert (root/name).read_text()==value
        assert (app/'bridge-config.js').read_text()=='old-bridge-config.js'
        assert (app/'config.xml').read_text()=='old-config.xml'
        con=sqlite3.connect(db)
        assert con.execute("SELECT value FROM properties WHERE handlerId='other'").fetchone()==('sentinel',)
        if expected:
            assert con.execute("SELECT value FROM properties WHERE handlerId='com.kindle.writer' AND name='supportedOrientation'").fetchone()==(expected,)
            for name in ['index.html','style.css','script.js']:assert (app/name).read_bytes()==(SRC/'frontend'/name).read_bytes()
            assert (root/'bridge-api').read_bytes()==(SRC/'bridge/bridge-api').read_bytes()
            assert len(list(p.glob('backup-*.db')))==int(mode!=expected)
            backup=next(app.parent.glob('KindleWriter.backup-*'))
            assert (backup/'bridge-api').read_text()==old_bridge
            assert (backup/'script.js').read_text()=='kindle-writer-v3-cache'
        else:
            assert (app/'script.js').read_text()=='kindle-writer-v3-cache'
            assert (root/'bridge-api').read_text()==old_bridge
            assert not list(p.glob('backup-*.db'))
        con.close()
        print('PASS: upgrade',mode)
