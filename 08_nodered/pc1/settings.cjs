const { spawn } = require('node:child_process');
const path = require('node:path');
const { createInterface } = require('node:readline');

let worker;
let pending;
let queue = Promise.resolve();

function sendOpc(request) {
    return new Promise(resolve => {
        if (!worker) {
            const child = spawn(path.join(__dirname, 'PuenteKuajo.exe'), ['--persistente'], { windowsHide: true });
            worker = child;
            const fail = error => {
                if (worker !== child) return;
                worker = undefined;
                pending?.({ ok: false, error });
            };
            child.on('error', error => fail(error.message));
            child.on('close', () => fail('El puente OPC se cerró'));
            child.stdin.on('error', error => fail(error.message));
            child.stderr.resume();
            createInterface({ input: child.stdout }).on('line', line => {
                if (worker !== child) return;
                try { pending?.(JSON.parse(line)); }
                catch { fail('La respuesta del puente OPC es inválida'); child.kill(); }
            });
        }
        const child = worker;
        const timer = setTimeout(() => {
            if (worker === child) worker = undefined;
            pending?.({ ok: false, error: 'El puente OPC no respondió dentro del plazo' });
            child.kill();
        }, 2600);
        pending = result => {
            clearTimeout(timer);
            pending = undefined;
            resolve(result);
        };
        child.stdin.write(JSON.stringify(request) + '\n');
    });
}

function callOpc(request) {
    const result = queue.then(() => sendOpc(request));
    queue = result.catch(() => {});
    return result;
}

module.exports = {
    uiHost: '127.0.0.1',
    uiPort: Number(process.env.KUAJO_UI_PORT || 1881),
    flowFilePretty: true,
    functionExternalModules: true,
    functionGlobalContext: process.env.KUAJO_ROLE === 'scada' ? {} : { kuajoOpc: callOpc },
    nodesDir: path.join(__dirname, 'node_modules', '@flowfuse'),
    contextStorage: { default: { module: 'memory' }, disk: { module: 'localfilesystem' } },
    telemetry: { enabled: false }
};
