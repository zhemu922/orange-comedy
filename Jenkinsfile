pipeline {
  agent any

  options {
    disableConcurrentBuilds()
    timestamps()
    timeout(time: 60, unit: 'MINUTES')
  }

  environment {
    APP_DIR = '/opt/orange-comedy'
    DEPLOY_USER = 'ubuntu'
    DEPLOY_HOME = '/home/ubuntu'
  }

  stages {
    stage('Sync app tree') {
      steps {
        sh '''
          set -euo pipefail
          if [ ! -d "$APP_DIR/.git" ]; then
            echo "Missing $APP_DIR. Run deploy/bootstrap.sh once before Jenkins deploys."
            exit 1
          fi
          sudo -u "$DEPLOY_USER" git -C "$APP_DIR" remote -v
          sudo -u "$DEPLOY_USER" git -C "$APP_DIR" fetch origin feat/business
          sudo -u "$DEPLOY_USER" git -C "$APP_DIR" checkout feat/business
          sudo -u "$DEPLOY_USER" git -C "$APP_DIR" reset --hard origin/feat/business
        '''
      }
    }

    stage('Install dependencies') {
      steps {
        sh '''
          set -euo pipefail
          sudo -u "$DEPLOY_USER" bash -lc '
            set -euo pipefail
            source "$HOME/.nvm/nvm.sh"
            cd /opt/orange-comedy
            if [ -f package-lock.json ]; then npm ci; else npm install; fi
          '
        '''
      }
    }

    stage('Build') {
      steps {
        sh '''
          set -euo pipefail
          if [ ! -f "$APP_DIR/.env.production" ]; then
            echo "Missing $APP_DIR/.env.production"
            exit 1
          fi
          sudo -u "$DEPLOY_USER" bash -lc '
            set -euo pipefail
            source "$HOME/.nvm/nvm.sh"
            set -a
            source /opt/orange-comedy/.env.production
            set +a
            cd /opt/orange-comedy
            npm run build
          '
        '''
      }
    }

    stage('Restart service') {
      steps {
        sh '''
          set -euo pipefail
          sudo systemctl restart orange-comedy
          sleep 3
          systemctl is-active --quiet orange-comedy
          curl -fsS http://127.0.0.1:3000/api/health
        '''
      }
    }
  }

  post {
    success {
      echo "Deployed feat/business. Open http://SERVER_PUBLIC_IP/"
    }
    failure {
      echo "Deploy failed. Check Jenkins console and: journalctl -u orange-comedy -n 100"
    }
  }
}
