import { createMercuryRuntime } from './host-runtime';
import { buildPairingInfo } from './network-info';

async function main() {
  const runtime = createMercuryRuntime();
  const { host, port } = await runtime.server.start();
  const pairing = buildPairingInfo(runtime.configStore.get());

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
