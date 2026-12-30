// Servidor para os testes de interface: IA de teste.
const { startMockAi } = await import('./mock-ai.js');
const { createAi } = await import('../../server/ai.js');
const { createMailServer } = await import('../../server/app.js');

const mock = await startMockAi(() => ({ text: JSON.stringify({ assunto: 'Pedido 4821 – nova previsão de entrega', corpo: 'Olá,\n\nO pedido 4821 das cadeiras ainda não chegou; o prazo era 10/12. Vocês podem informar a nova data até amanhã?\n\nObrigado,\n[seu nome]', mudancas: [{ o_que: 'Tom mais neutro', por_que: 'Maiúsculas soavam como grito' }] }), usage: { input: 600, output: 200 } }));
const server = createMailServer({ ai: createAi(mock.config('anthropic'), { retries: 0 }), rateLimit: { limit: 10_000, windowMs: 60_000 } });
server.listen(0, '127.0.0.1', () => console.log(`PORT=${server.address().port}`));
process.on('SIGTERM', () => server.close(() => mock.close().then(() => process.exit(0))));
