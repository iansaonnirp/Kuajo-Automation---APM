const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

const root = __dirname;
const sourceFlow = path.join(root, 'Kuajo_Equipo2_P1_V3.json');
const runtime = path.join(root, 'runtime-nx');
const deployedFlow = path.join(runtime, 'flows.json');
const brokerConfig = path.join(root, 'broker-p3.json');
const configured = fs.existsSync(brokerConfig)
    ? JSON.parse(fs.readFileSync(brokerConfig, 'utf8').replace(/^\uFEFF/, '')).url
    : null;
const remote = process.env.KUAJO_BROKER_SCADA || configured;
if (remote) {
    const endpoint = new URL(remote);
    if (!['mqtt:', 'mqtts:', 'ws:', 'wss:'].includes(endpoint.protocol) || endpoint.username || endpoint.password)
        throw new Error('Indica una URL MQTT sin credenciales incrustadas en KUAJO_BROKER_SCADA');
}
const env = {
    ...process.env,
    KUAJO_ROLE: 'nx',
    KUAJO_MQTT_HOST: remote || '127.0.0.1',
    KUAJO_MQTT_PORT: process.env.KUAJO_MQTT_PORT || '1883',
    KUAJO_UI_PORT: process.env.KUAJO_UI_PORT || '1881',
    KUAJO_OPC_TOPIC: process.env.KUAJO_OPC_TOPIC || 'KUAJO3'
};
const candidates = [
    process.env.KUAJO_NODE_RED,
    path.join(root, 'node_modules', 'node-red', 'red.js'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Node-RED', 'node_modules', 'node-red', 'red.js'),
    path.join(process.env.APPDATA || '', 'npm', 'node_modules', 'node-red', 'red.js')
];
const nodeRed = candidates.find(candidate => candidate && fs.existsSync(candidate));
if (!nodeRed) throw new Error('Instala Node-RED o indica la ruta a red.js en KUAJO_NODE_RED');
fs.mkdirSync(runtime, { recursive:true });
if (!fs.existsSync(deployedFlow)) fs.copyFileSync(sourceFlow,deployedFlow);

function startEditor() {
    const editor = spawn(process.execPath,
        [nodeRed,'--userDir',runtime,'--settings',path.join(root,'settings.cjs'),'--no-telemetry',deployedFlow],
        {env,stdio:'inherit',windowsHide:true});
    editor.on('error',error => { console.error(error.message); process.exit(1); });
    editor.on('exit',code => process.exit(code ?? 1));
    process.on('SIGINT',() => editor.kill());
}

if (remote) {
    startEditor();
} else {
    const broker = require('aedes')();
    const listener = net.createServer(broker.handle);
    listener.on('error',error => {
        console.error('No se pudo abrir el broker local: '+error.message);
        process.exit(1);
    });
    listener.listen(Number(env.KUAJO_MQTT_PORT),'127.0.0.1',() => {
        console.log('Broker local NX en 127.0.0.1:'+env.KUAJO_MQTT_PORT);
        startEditor();
    });
}
