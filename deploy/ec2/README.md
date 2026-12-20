# ColdNight Dispatch on one AWS EC2 instance

This package serves the Operations frontend and the existing Java backend together. The website and `/api` share one address; Java talks to **DynamoDB Local** on that instance. No API Gateway, Lambda, IAM access keys, or managed DynamoDB table are required for this mode. The original AWS SAM configuration is unchanged for those who want to deploy those services instead.

This is the **private recording setup**, not a public volunteer site. Use fictional names and locations only. The EC2 security group should allow SSH TCP 22 **only from your IP**, and **no inbound 8000 or 8080**. The app listens only on the instance's loopback. Open it on your PC through SSH forwarding; traffic crossing the network is encrypted by SSH. If you need a public HTTPS URL, configure a TLS gateway and review access separately rather than opening these ports. EC2, its disk, and any public IPv4 can incur charges; check the account's limits before creating the instance.

## 1. Prepare and upload

Choose an **x86_64 Linux** EC2 instance; use the SSH connection command AWS shows for your instance and keep the PEM file on your own computer. Install Java 21 plus `curl`, `tar`, and systemd (on Ubuntu 24.04: `sudo apt-get update && sudo apt-get install -y openjdk-21-jre-headless curl tar`). On Amazon Linux 2023, install the [headless Corretto 21 package](https://docs.aws.amazon.com/corretto/latest/corretto-21-ug/amazon-linux-install.html) with `sudo dnf install -y java-21-amazon-corretto-headless`. Check `java -version`.

Use the **EC2 Runtime** ZIP if available (already built), or build an identical release from the GitHub checkout with Node 22+, JDK 21, and Maven 3.9+:

```bash
bash deploy/ec2/build-release.sh /tmp/coldnight-release
tar -czf coldnight-release.tar.gz -C /tmp/coldnight-release .
```

Transfer the release to the instance using SCP or your GitHub release download. Never upload SSH keys, credentials, or database files to GitHub. Unpack on the instance; go into the folder with `install-release.sh`:

```bash
sudo bash ./install-release.sh
```

The script downloads the official DynamoDB Local archive, verifies the published checksum, and runs two systemd services as an unprivileged user. It persists demo data under `/var/lib/coldnight`. DynamoDB Local is not a production database; the app enforces pickup expiry, but do not rely on managed TTL cleanup here.

## 2. Open and verify from Windows

Keep this PowerShell window open (use your own PEM, username, and public DNS):

```powershell
ssh -i "C:\path\to\key.pem" -N -L 127.0.0.1:8080:127.0.0.1:8080 USER@YOUR_EC2_PUBLIC_DNS
```

Open `http://127.0.0.1:8080/`. That is the local entrance to the **EC2-hosted instance**, not a separate local backend. Validate one new claim race (HTTP 200 and 409), reload the winner, raise demand to 40, claim the extra 16, and record each delivery. You can also run `node scripts/verify-api.mjs 10` and `node scripts/verify-split.mjs` from the source checkout with `API_URL=http://127.0.0.1:8080/api`. Label your video accurately: **AWS EC2 running Java and DynamoDB Local**, not Lambda or managed DynamoDB.

## 3. Update or clean up

Build/upload the next release and rerun the installer on the same instance. It keeps the database and the previous app release. Check `sudo systemctl status coldnight-app coldnight-dynamo` and `sudo journalctl -u coldnight-app -n 50` if startup fails. Confirm the public recording and repo before terminating the instance. Check for retained disks or IP allocations you no longer need. Back up required data before deleting anything, and don't put demonstration participant information in a public repository.
