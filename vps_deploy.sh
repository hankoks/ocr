#!/bin/bash
set -e
echo "Deploying LensOCR..."

cd /var/www/lensocr
tar -xzf lensocr.tar.gz
rm lensocr.tar.gz


# Install backend dependencies
echo "Installing dependencies..."
npm install --production=false

# Build frontend
echo "Building frontend..."
npm run build

# Start with PM2
echo "Configuring PM2..."
pm2 start server.js --name "lensocr" --env NODE_ENV=production
pm2 save
pm2 startup systemd -u root --hp /root || true

# Nginx config
echo "Configuring Nginx..."
cat <<EOF > /etc/nginx/conf.d/lensocr.conf
server {
    listen 80;
    server_name inkorstudio.online;

    # Frontend Static Files
    root /var/www/lensocr/dist;
    index index.html;

    location / {
        try_files \$uri \$uri/ /index.html;
    }

    # API Proxy
    location /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        
        # Increased body size for large image uploads
        client_max_body_size 50M;
    }

    # Socket.IO Proxy
    location /socket.io/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "Upgrade";
        proxy_set_header Host \$host;
        proxy_read_timeout 86400;
    }
}
EOF

# Remove default nginx conf
rm -f /etc/nginx/conf.d/default.conf || true

systemctl enable nginx
systemctl restart nginx

echo "Deployment finished! You can now request an SSL cert with Let's Encrypt."
