function replaceRequired(input, target, value) {
  const next = input.replace(target, value)
  if (next === input) throw Error('原生工程模板格式有变，请检查生成的文件')
  return next
}

export function androidManifest(input) {
  let text = input
  if (!text.includes('xmlns:tools='))
    text = replaceRequired(
      text,
      '<manifest ',
      '<manifest xmlns:tools="http://schemas.android.com/tools" ',
    )
  text = text.replace('android:allowBackup="true"', 'android:allowBackup="false"')
  if (!text.includes('android.permission.RECORD_AUDIO')) {
    text = replaceRequired(
      text,
      '</manifest>',
      '    <uses-permission android:name="android.permission.RECORD_AUDIO" />\n</manifest>',
    )
  }
  const inexact =
    '<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" tools:node="remove" />'
  if (!text.includes(inexact)) {
    if (text.includes('android.permission.SCHEDULE_EXACT_ALARM')) throw Error('请检查精确闹钟权限冲突')
    text = replaceRequired(text, '</manifest>', '    ' + inexact + '\n</manifest>')
  }
  for (const key of ['firebase_messaging_auto_init_enabled', 'firebase_analytics_collection_enabled']) {
    const disabled = '<meta-data android:name="' + key + '" android:value="false" />'
    if (text.includes(disabled)) continue
    if (text.includes(key)) throw Error('请检查 Firebase 自动初始化配置')
    text = replaceRequired(text, '    </application>', '        ' + disabled + '\n    </application>')
  }
  return text
}

export function iosInfo(input) {
  if (input.includes('NSMicrophoneUsageDescription')) return input
  return replaceRequired(
    input,
    '<plist version="1.0">\n<dict>',
    '<plist version="1.0">\n<dict>\n\t<key>NSMicrophoneUsageDescription</key>\n\t<string>跟读时记录你的发音，供你回听。选择发音评估后才会发送录音。</string>',
  )
}

export function iosDelegate(input, push) {
  const base = input.replace(/\n    \/\/ BEGIN HIYORI PUSH\n[\s\S]*?\n    \/\/ END HIYORI PUSH\n/, '')
  if (!push) return base
  if (/did(?:FailToRegisterForRemoteNotifications|RegisterForRemoteNotifications)/.test(base))
    throw Error('AppDelegate 已有推送注册回调，请检查后再同步')
  const code = [
    '    // BEGIN HIYORI PUSH',
    '    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {',
    '        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)',
    '    }',
    '',
    '    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {',
    '        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)',
    '    }',
    '    // END HIYORI PUSH',
  ].join('\n')
  const marker = 'class AppDelegate: UIResponder, UIApplicationDelegate {'
  return replaceRequired(base, marker, marker + '\n' + code + '\n')
}

export function googleClient(text, appId) {
  let json
  try {
    json = JSON.parse(text)
  } catch {
    throw Error('Firebase 客户端配置无法读取')
  }
  if (
    json?.private_key ||
    json?.type === 'service_account' ||
    !Array.isArray(json?.client) ||
    !json.client.some((c) => c?.client_info?.android_client_info?.package_name === appId)
  )
    throw Error('请使用包名一致的 Android google-services.json 客户端配置')
  return text
}
