# Лабораторная работа - Kubernetes + Minikube

Разворачиваем простое Node.js приложение в локальном кластере Kubernetes,
настраиваем автомасштабирование и мониторинг через Grafana.

## Что делали в этой работе

- Установили Minikube и запустили локальный кластер Kubernetes
- Написали простое Node.js приложение и упаковали его в Docker-образ
- Задеплоили приложение с тремя репликами
- Подключили Metrics Server для сбора метрик
- Настроили HPA - автоматическое масштабирование подов под нагрузкой
- Установили Prometheus и Grafana, настроили дашборд мониторинга

## Что нужно установить перед началом

- [Docker Desktop](https://desktop.docker.com/win/main/amd64/Docker%20Desktop%20Installer.exe)
- Minikube и kubectl:

```powershell
winget install Kubernetes.minikube
winget install Kubernetes.kubectl
```

- Helm:

```powershell
winget install Helm.Helm
```

После установки Docker Desktop - перезагрузи компьютер.
После установки Minikube и kubectl - закрой и открой PowerShell заново.

## Структура проекта

```
k8s-app/
├── app.js            # Node.js сервер
├── package.json      # описание проекта
├── Dockerfile        # инструкция сборки образа
└── deployment.yaml   # манифест Kubernetes
```

## Как запустить

### 1. Запускаем кластер

```powershell
minikube start --driver=docker
```

Первый запуск занимает 3-5 минут - скачивается образ кластера.

### 2. Переключаем Docker на Minikube

Это важно - без этого шага образ не попадёт в кластер:

```powershell
minikube docker-env --shell powershell | Invoke-Expression
```

### 3. Собираем Docker-образ

```powershell
docker build -t my-app:1.0 .
```

Проверяем что образ появился:

```powershell
docker images | findstr my-app
```

### 4. Деплоим приложение

```powershell
kubectl apply -f deployment.yaml
```

Ждём пока все три пода запустятся:

```powershell
kubectl get pods -w
```

Все три пода должны показать статус `Running`. Нажми Ctrl+C чтобы выйти.

### 5. Открываем приложение в браузере

```powershell
minikube service k8s-app
```

Окно PowerShell нужно оставить открытым - оно держит соединение.
В браузере увидишь имя пода который ответил на запрос.

## Как работает автомасштабирование

### Устанавливаем Metrics Server

```powershell
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
```

Применяем патч для работы в Minikube:

```powershell
@'
[{"op":"add","path":"/spec/template/spec/containers/0/args/-","value":"--kubelet-insecure-tls"}]
'@ | Out-File -FilePath patch.json -Encoding utf8

kubectl patch deployment metrics-server -n kube-system --type=json --patch-file patch.json
```

Через 1-2 минуты проверяем:

```powershell
kubectl top pods
```

Если видишь числа - Metrics Server работает.

### Создаём HPA

```powershell
kubectl autoscale deployment k8s-app --cpu-percent=50 --min=2 --max=5
```

Проверяем:

```powershell
kubectl get hpa
```

В колонке TARGETS увидишь текущую нагрузку и порог. Пока нагрузки нет - поды держатся на минимуме (2).

### Тестируем автоскейлинг

Открой два окна PowerShell.

**Окно 1 - создаём нагрузку:**

```powershell
kubectl run load-generator `
  --image=busybox `
  --restart=Never `
  -it --rm `
  -- /bin/sh -c "while sleep 0.01; do wget -q -O- http://k8s-app; done"
```

**Окно 2 - наблюдаем:**

```powershell
kubectl get hpa -w
```

Через 1-2 минуты увидишь как нагрузка растёт и Kubernetes добавляет поды до 5.
Останови нагрузку (Ctrl+C в Окне 1) - поды вернутся к 2.

## Мониторинг через Grafana

### Устанавливаем Prometheus и Grafana

```powershell
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update

helm install prometheus prometheus-community/kube-prometheus-stack `
  --namespace monitoring `
  --create-namespace
```

Ждём пока все поды поднимутся:

```powershell
kubectl get pods -n monitoring -w
```

Все поды должны стать `Running`. Занимает 3-5 минут.

### Открываем Grafana

```powershell
kubectl port-forward -n monitoring svc/prometheus-grafana 3000:80
```

Открываем в браузере: `http://localhost:3000`

Логин: `admin`

Пароль узнаём командой:

```powershell
kubectl get secret -n monitoring prometheus-grafana -o jsonpath="{.data.admin-password}" | ForEach-Object { [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($_)) }
```

### Настраиваем дашборд

**Способ 1 - готовый дашборд (быстро):**

1. Левое меню → **Dashboards** → **New** → **Import**
2. В поле вводим `6417` → **Load**
3. Выбираем источник **Prometheus** → **Import**

**Способ 2 - свой дашборд:**

1. Левое меню → **Dashboards** → **New** → **New Dashboard**
2. **Add visualization** → выбираем **Prometheus**
3. Переключаем режим на **Code** (кнопка справа над полем запроса)
4. Вставляем запрос:

```promql
rate(container_cpu_usage_seconds_total{namespace="default", pod=~"k8s-app.*", container="k8s-app"}[1m])
```

5. В поле **Legend** пишем `{{pod}}`
6. Нажимаем **Run queries** - появится график CPU по каждому поду
7. Сохраняем: иконка дискеты → название **"My App Monitoring"** → **Save**

## Полезные команды

```powershell
# Статус кластера
minikube status

# Список подов
kubectl get pods

# Метрики подов
kubectl top pods

# Статус автоскейлера
kubectl get hpa

# Все ресурсы
kubectl get all

# Логи пода
kubectl logs имя-пода

# Остановить кластер
minikube stop

# Запустить снова
minikube start
```

## Частые проблемы

**Поды в статусе `ImagePullBackOff`**

Образ собран не в окружении Minikube. Выполни и пересобери:

```powershell
minikube docker-env --shell powershell | Invoke-Expression
docker build -t my-app:1.0 .
kubectl rollout restart deployment k8s-app
```

**`kubectl top pods` выдаёт ошибку**

Metrics Server ещё не запустился. Подожди минуту и попробуй снова.

**HPA показывает `<unknown>` в TARGETS**

Убедись что в `deployment.yaml` указаны `resources.requests.cpu`.
Без этого HPA не знает от чего считать проценты.

**Grafana не открывается**

`port-forward` работает только пока открыт терминал с этой командой.
Открой новый PowerShell и запусти снова:

```powershell
kubectl port-forward -n monitoring svc/prometheus-grafana 3000:80
```

## Итог

| Компонент | Что делает |
|-----------|-----------|
| Minikube | Локальный кластер Kubernetes |
| Docker | Упаковывает приложение в образ |
| Deployment | Держит 3 копии приложения |
| Service | Открывает доступ к подам |
| Metrics Server | Собирает CPU/RAM метрики |
| HPA | Масштабирует поды при нагрузке (2-5 штук) |
| Prometheus | Хранит историю метрик |
| Grafana | Строит графики по метрикам |
