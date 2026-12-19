"""Test the packaged peer guard without running TCC code. Supply a locked, extracted Electron .app."""
from pathlib import Path
import os
import plistlib
import shutil
import socket
import subprocess as sp
import sys
import tempfile

source = Path(__file__).resolve().parents[2] / '.loft-core/native/computer-use-macos/Sources'
main = (source / 'OrcaComputerUseMacOS/main.swift').read_text()
guard = main[main.index('private func peerProcessId'):main.index('@MainActor\nprivate func runAgent(')]
production = 'com.yuzheng.agentloft.studio'

def sign(app):
    sp.run(['codesign', '-fs', '-', '--timestamp=none', app], check=True)

def fixture(name, host_id, helper_id):
    app = root / (name + '.app')
    sp.run(['cp', '-cR', sys.argv[1], app], check=True)
    contents = app / 'Contents'
    exe = contents / 'MacOS/Agent Loft'
    (contents / 'MacOS/Orca').rename(exe)
    plist = contents / 'Info.plist'
    info = plistlib.loads(plist.read_bytes())
    info.update(CFBundleExecutable=exe.name, CFBundleIdentifier=host_id)
    plist.write_bytes(plistlib.dumps(info))
    resources = contents / 'Resources'
    helper = resources / 'Probe.app'
    probe = helper / 'Contents/MacOS/probe'
    probe.parent.mkdir(parents=True)
    shutil.copy2(root / 'probe', probe)
    (helper / 'Contents/Info.plist').write_bytes(plistlib.dumps(dict(
        CFBundleExecutable='probe', CFBundleIdentifier=helper_id+'.computer-use', CFBundlePackageType='APPL')))
    sign(helper)
    entry = resources / 'app.asar.unpacked/out/main/computer-sidecar.js'
    entry.write_text("require('node:net').connect(process.env.TEST_SOCKET).on('end',()=>process.exit(0))")
    sign(app)
    return exe, entry, probe

def check(label, caller, receiver, expected, fork=False):
    exe, entry, _ = caller
    args = [exe,entry]
    if fork:
        args = [exe, '-e', "require('node:child_process').fork(process.argv[1],[],{execArgv:['--max-semi-space-size=4']})",entry]
    with socket.socket(socket.AF_UNIX) as server:
        server.bind('peer.sock')
        server.settimeout(10)
        server.listen()
        with sp.Popen(args, env=dict(os.environ, ELECTRON_RUN_AS_NODE='1',TEST_SOCKET='peer.sock')) as child:
            conn, _ = server.accept()
            with conn:
                result = sp.check_output([receiver[2],str(conn.fileno())], pass_fds=(conn.fileno(),),timeout=15)
            child.wait(timeout=10)
        os.unlink('peer.sock')
        print(label, result.strip(),flush=True)
        assert result.strip() == (b'true' if expected else b'false')

with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp).resolve()
    sys.argv[1] = str(Path(sys.argv[1]).resolve())
    os.chdir(root)
    Path('main.swift').write_text('import Foundation\nimport Security\n' + guard +
                                  '\nprint(isAuthorizedAgentPeer(fd: Int32(CommandLine.arguments[1])!))\n')
    sp.run(['swiftc', 'main.swift',source/'OrcaComputerUseMacOSCore/TrustedOrcaApplication.swift','-o','probe'],check=True)
    prod = fixture('Production Space',production,production)
    trial = fixture('Trial',production+'.trial',production+'.trial')
    check('direct',prod,prod,True)
    check('fork',prod,prod,True,True)
    check('trial fork',trial,trial,True,True)
    # Even the correct signed host cannot substitute a different script.
    wrong_entry = prod[1].with_name('other.js')
    shutil.copyfile(prod[1], wrong_entry)
    sign(prod[0].parents[2])
    check('wrong entry', (prod[0], wrong_entry, prod[2]), prod, False)
    check('cross flavor',trial,prod,False)
    check('same id other copy',fixture('Copy',production,production),prod,False)
    mismatch = fixture('Mismatch',production,production+'.trial')
    check('wrong registration',mismatch,mismatch,False)
    bad = fixture('Bad',production+'.extra',production+'.extra')
    check('prefix',bad,bad,False)
    prod[1].write_text(prod[1].read_text()+'\n')
    check('modified sealed resource',prod,prod,False)
