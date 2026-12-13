// Roda o servidor sem o Electron (para testar no navegador)
const path = require('path');
const { startServer } = require('../src/server');
startServer({ dataDir: path.join(__dirname, '..', '.devdata'), port: 3456 }).then(s => {
  console.log(`Operador: http://localhost:${s.port}/operator?token=${s.token}`);
  console.log(`Telão:    http://localhost:${s.port}/screen?token=${s.token}`);
  console.log(`Celular:  http://localhost:${s.port}/`);
});
