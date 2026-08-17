#!/bin/bash
set -e
echo "Starting VPS Setup for LensOCR on AlmaLinux 9..."

# 1. Update OS and install prerequisites
echo "Updating OS..."
apt-get update -y
apt-get install -y git curl wget tar unzip nano jq make g++ ufw nginx

# 2. Configure Firewall
echo "Configuring Firewall..."
ufw allow 'Nginx Full'
ufw allow OpenSSH
ufw --force enable

# 3. Install Node.js LTS (v20)
echo "Installing Node.js..."
if ! command -v node &> /dev/null; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt-get install -y nodejs
fi
npm install -g pm2

# 4. Prepare application directory
echo "Preparing application directory..."
mkdir -p /var/www/lensocr
chown -R root:root /var/www/lensocr
cd /var/www/lensocr

echo "VPS Provisioning Complete!"
