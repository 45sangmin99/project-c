#!/usr/bin/env bash
# No secrets in the command document. Use an IMDSv2 profile on a dedicated
# private instance, never the developer's credentials or a shared SSH key.
set -euo pipefail
umask 077
export KUBECONFIG="$PWD/.kubeconfig"
export PATH=/usr/local/bin:$PATH
if [[ ! -e /opt/sphinx-tools-v1 ]]; then
  echo 'SPHINX installing pinned operator tools'
  curl --retry 3 -fsSL --max-time 90 https://dl.k8s.io/release/v1.36.0/bin/linux/amd64/kubectl -o kubectl
  echo '123d8c8844f46b1244c547fffb3c17180c0c26dac9890589fe7e67763298748e  kubectl' | sha256sum -c -
  install -m 755 kubectl /usr/local/bin/kubectl
  curl --retry 3 -fsSL --max-time 90 https://get.helm.sh/helm-v3.19.0-linux-amd64.tar.gz -o helm.tar.gz
  echo 'a7f81ce08007091b86d8bd696eb4d86b8d0f2e1b9f6c714be62f82f96a594496  helm.tar.gz' | sha256sum -c -
  tar -xzf helm.tar.gz linux-amd64/helm
  install -m 755 linux-amd64/helm /usr/local/bin/helm
  dnf install -qy postgresql16 openssl >/dev/null
  curl --retry 3 -fsSL --max-time 90 https://truststore.pki.rds.amazonaws.com/ap-northeast-2/ap-northeast-2-bundle.pem -o /etc/ssl/rds.pem
  touch /opt/sphinx-tools-v1
fi
aws eks update-kubeconfig --name sphinx-prod --alias sphinx-prod --kubeconfig "$KUBECONFIG" >/dev/null
python3 -B ops/prod_host.py
