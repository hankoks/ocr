const { Client } = require('ssh2');

const conn = new Client();
conn.on('ready', () => {
  const cmd = `
    export MAMBA_ROOT_PREFIX=/root/.local/share/mamba
    eval "$(/root/.local/bin/micromamba shell hook -s bash)"
    micromamba activate iopaint_env
    pip uninstall -y opencv-python
    pip install opencv-python-headless
    systemctl restart iopaint
  `;
  conn.exec(cmd, (err, stream) => {
    if (err) throw err;
    stream.on('close', () => {
      console.log('\n--- Done ---');
      conn.end();
    })
    .on('data', d => process.stdout.write(d))
    .stderr.on('data', d => process.stderr.write(d));
  });
}).connect({
  host: '207.180.236.59',
  port: 22,
  username: 'root',
  password: '0672389133',
  readyTimeout: 10000
});
