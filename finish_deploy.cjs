const { Client } = require('ssh2');
const conn = new Client();

const commands = `
set -e
echo "Running Setup..."
cd /root
if [ -f "lensocr.tar.gz" ]; then
  mkdir -p /var/www/lensocr
  echo "Extracting base app..."
  tar -xzf lensocr.tar.gz -C /var/www/lensocr/ || echo "Warning: extraction had minor issues"
fi

echo "Copying scripts to root..."
cp -n /var/www/lensocr/vps_setup.sh /root/ 2>/dev/null || true
cp -n /var/www/lensocr/vps_deploy.sh /root/ 2>/dev/null || true
cp -n /var/www/lensocr/.env /root/ 2>/dev/null || true

chmod +x /root/vps_setup.sh /root/vps_deploy.sh || true

echo "Running VPS Provisioning..."
/root/vps_setup.sh || true

cd /var/www/lensocr
echo "Applying new dist.zip (hot patch)..."
rm -rf dist
unzip -q /root/dist.zip -d .

echo "Installing dependencies..."
npm install --production=false || true

echo "Starting PM2..."
pm2 restart lensocr || pm2 start server.js --name "lensocr" --env NODE_ENV=production
pm2 save

echo "Setting up Nginx..."
cat <<EOF > /etc/nginx/conf.d/lensocr.conf
server {
    listen 80;
    server_name inkorstudio.online;
    root /var/www/lensocr/dist;
    index index.html;
    location / { try_files \\$uri \\$uri/ /index.html; }
    location /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host \\$host;
        proxy_set_header X-Real-IP \\$remote_addr;
        proxy_set_header X-Forwarded-For \\$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \\$scheme;
        client_max_body_size 50M;
    }
    location /socket.io/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \\$http_upgrade;
        proxy_set_header Connection "Upgrade";
        proxy_set_header Host \\$host;
        proxy_read_timeout 86400;
    }
}
EOF
systemctl restart nginx
echo "Deployment COMPLETE!"
`;

conn.on('ready', () => {
  console.log('SSH Client ready. Running deployment commands...');
  conn.exec(commands, (err, stream) => {
    if (err) throw err;
    stream.on('close', () => conn.end()).on('data', d => process.stdout.write(d.toString()));
    stream.stderr.on('data', d => process.stderr.write(d.toString()));
  });
}).connect({ host: '104.219.248.177', username: 'root', password: 'FrT7u9Z0yfg1ClRJ95' });
