# Jenkins 同机手动部署（百度云）

目标：Jenkins 与 OrangeComedy 装在同一台云主机；在 Jenkins 点 **Build Now** 拉取 `feat/business`、构建并重启服务。手机访问仍用公网 IP：`http://公网IP/`（不需要域名）。

## 资源提醒

2C2G 机器偏紧。必须先有 **2G swap**；Jenkins 堆内存默认压到 **256m**。构建期间可能较慢，避免同时跑其他重任务。

## 一次性准备

1. 安全组放行：**TCP 22**、**TCP 80**（应用）、**TCP 8080**（Jenkins）。不要对公网开放 3000。
2. SSH 登录服务器后：

```bash
# 首次装应用（口令至少 12 位）
sudo ORANGECOMEDY_ACCESS_PASSWORD='你的长随机口令' bash -c \
  'curl -fsSL https://raw.githubusercontent.com/zhemu922/orange-comedy/feat/business/deploy/bootstrap.sh -o /tmp/bootstrap.sh && bash /tmp/bootstrap.sh'
# 若仓库已在 /opt/orange-comedy：
# cd /opt/orange-comedy && sudo ORANGECOMEDY_ACCESS_PASSWORD='...' bash deploy/bootstrap.sh

# 安装 Jenkins
cd /opt/orange-comedy
sudo bash deploy/install-jenkins.sh
```

3. 浏览器打开 `http://公网IP:8080/`，用初始管理员密码完成向导（安装推荐插件即可）。

## 创建 Pipeline 任务

1. **New Item** → 名称如 `orange-comedy-deploy` → **Pipeline**
2. Pipeline 定义选 **Pipeline script from SCM**
3. SCM：Git  
   - Repository URL：`https://github.com/zhemu922/orange-comedy.git`  
   - Branch：`*/feat/business`  
   - Script Path：`Jenkinsfile`
4. 保存后点 **Build Now**

成功后检查：

```bash
curl -fsS http://127.0.0.1:3000/api/health
systemctl status orange-comedy --no-pager
```

手机打开：`http://公网IP/` → 输入部署口令 → 登录。

## 日常更新

本地改完并 `git push origin feat/business` 后，打开 Jenkins → 该任务 → **Build Now**。

## 相关文件

- [`Jenkinsfile`](../Jenkinsfile)：同步代码、`npm ci`、`npm run build`、重启 `orange-comedy`
- [`deploy/bootstrap.sh`](bootstrap.sh)：swap、Node、Nginx、systemd、首次 `.env.production`
- [`deploy/install-jenkins.sh`](install-jenkins.sh)：Java 17 + Jenkins + 有限 sudo
