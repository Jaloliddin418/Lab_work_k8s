const http = require('http');
const server = http.createServer((req, res) => {
     res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
     res.end('Hello from Kubernetes!\nPod: ' + process.env.HOSTNAME + '\n');
});


server.listen(3000, () => {
  console.log('Server running on port 3000');
});
