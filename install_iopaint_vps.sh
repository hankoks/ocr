#!/bin/bash
set -e

echo "Installing dependencies..."
apt-get update -y && apt-get install -y bzip2

echo "Installing Micromamba on Old VPS..."
if [ ! -d "/root/.local/bin/micromamba" ]; then
    wget -qO- https://micro.mamba.pm/api/micromamba/linux-64/latest | tar -xvj bin/micromamba
    mkdir -p /root/.local/bin
    mv bin/micromamba /root/.local/bin/
    rm -rf bin
fi

export PATH="$PATH:/root/.local/bin"
eval "$(micromamba shell hook -s bash)"

echo "Creating iopaint_env..."
micromamba create -y -n iopaint_env -c conda-forge python=3.10

echo "Installing IOPaint..."
micromamba run -n iopaint_env pip install iopaint

echo "Creating systemd service for IOPaint..."
cat <<EOF > /etc/systemd/system/iopaint.service
[Unit]
Description=IOPaint Server
After=network.target

[Service]
Type=simple
User=root
ExecStart=/root/.local/bin/micromamba run -n iopaint_env iopaint start --model=lama --device=cpu --host=0.0.0.0 --port=8080
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable iopaint
systemctl restart iopaint

echo "IOPaint setup complete!"
