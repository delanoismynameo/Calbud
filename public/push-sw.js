// Push handlers for Calbud, loaded into the PWA service worker by vite.config.ts (workbox.importScripts).

// Handle push events
self.addEventListener('push', (event) => {
  // Senders put { title, body } in the payload — meal reminders and Connect
  // Four "your turn" nudges both do — so show what was sent, falling back to
  // the meal defaults for an empty or malformed payload.
  event.waitUntil((async () => {
    let data = {}
    try {
      data = event.data ? await event.data.json() : {}
    } catch {
      data = {}
    }
    const options = {
      body: data.body || 'Time to log your meal!',
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      data: {
        // A game nudge deep-links to its screen with a hash fragment
        // ("#/us?game=connect4"), resolved against the app's base path. Any
        // other payload opens the app at its base path.
        url: typeof data.url === 'string' && data.url.startsWith('#')
          ? data.url
          : self.registration.scope,
      },
    }

    await self.registration.showNotification(data.title || 'Meal Reminder', options)
  })())
})

// Handle notification click
self.addEventListener('notificationclick', (event) => {
  const url = event.notification.data?.url || self.registration.scope

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // If a window is already open at exactly this url, focus it
      for (const client of clientList) {
        if (client.url === url && 'focus' in client) {
          return client.focus()
        }
      }
      // Otherwise, a Calbud window may already be open somewhere else: send
      // it to this url instead of opening a second copy of the app.
      const open = clientList.find((client) => client.url.startsWith(self.registration.scope))
      if (open) {
        if ('navigate' in open && typeof open.navigate === 'function') void open.navigate(url)
        return open.focus()
      }
      // If no window is open, open a new one
      if (self.clients.openWindow) {
        return self.clients.openWindow(url)
      }
      return null
    })
  )

  event.notification.close()
})

// Handle notification close
self.addEventListener('notificationclose', (event) => {
})

