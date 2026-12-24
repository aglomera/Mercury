"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const host_runtime_1 = require("./host-runtime");
const network_info_1 = require("./network-info");
async function main() {
    const runtime = (0, host_runtime_1.createMercuryRuntime)();
    const { host, port } = await runtime.server.start();
    const pairing = (0, network_info_1.buildPairingInfo)(runtime.configStore.get());
    console.log('');
    console.log('=== Mercury Desktop Host (Headless) ===');
    console.log(`Config:     ${runtime.configStore.getPath()}`);
    console.log(`Escutando:  http://${host}:${port}  (WS: ws://${pairing.host}:${port}/ws)`);
    console.log(`MAC (WoL):  ${pairing.mac || 'não detectado'}`);
    console.log(`Broadcast:  ${pairing.broadcast}:${pairing.wolPort}`);
    console.log(`Token:      ${pairing.token}`);
    console.log('');
    const handleExit = async () => {
        console.log('\nEncerrando Mercury...');
        await runtime.shutdown();
        process.exit(0);
    };
    process.on('SIGINT', handleExit);
    process.on('SIGTERM', handleExit);
}
main().catch((err) => {
    console.error('Erro fatal ao iniciar Mercury headless:', err);
    process.exit(1);
});
