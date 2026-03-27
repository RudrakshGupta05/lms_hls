;(function () {
  "use strict"

  const HLS_JS_CDN = "https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js"
  const PROCESSED_ATTR = "data-lms-hls-init"
  const LESSON_API = "lms.lms.utils.get_lesson"

  let hlsLoaded = false
  let hlsReady = false
  let pendingCallbacks = []
  let editorObserver = null
  let routeObserver = null
  let currentLesson = null

  function requireHls(cb) {
    if (hlsReady) {
      cb()
      return
    }

    pendingCallbacks.push(cb)
    if (hlsLoaded) return

    hlsLoaded = true
    const script = document.createElement("script")
    script.src = HLS_JS_CDN
    script.onload = function () {
      hlsReady = true
      pendingCallbacks.forEach(function (fn) {
        fn()
      })
      pendingCallbacks = []
    }
    script.onerror = function () {
      console.error("[lms_hls] Failed to load HLS.js from CDN:", HLS_JS_CDN)
    }
    document.head.appendChild(script)
  }

  function isHlsUrl(url) {
    if (!url) return false
    const path = url.split("?")[0].split("#")[0]
    return path.toLowerCase().endsWith(".m3u8")
  }

  function buildWrapper(lessonName) {
    const wrapper = document.createElement("div")
    wrapper.className = "lms-hls-wrapper"
    wrapper.setAttribute(PROCESSED_ATTR, "1")
    if (lessonName) wrapper.setAttribute("data-lesson", lessonName)

    const spinner = document.createElement("div")
    spinner.className = "lms-hls-loading"
    wrapper.appendChild(spinner)

    const video = document.createElement("video")
    video.setAttribute("playsinline", "")
    video.setAttribute("controls", "")
    wrapper.appendChild(video)

    return { wrapper, spinner, video }
  }

  function showError(wrapper, spinner, message) {
    if (spinner && spinner.parentNode === wrapper) {
      wrapper.removeChild(spinner)
    }

    const err = document.createElement("div")
    err.className = "lms-hls-error"
    err.innerHTML =
      '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/>' +
      '<line x1="12" y1="8" x2="12" y2="12"/>' +
      '<line x1="12" y1="16" x2="12.01" y2="16"/></svg>' +
      "<span>" + (message || "Video could not be loaded.") + "</span>"
    wrapper.appendChild(err)
  }

  function wrapWithPlyr(video) {
    if (!window.Plyr) return

    try {
      new window.Plyr(video, {
        controls: [
          "play-large",
          "play",
          "progress",
          "current-time",
          "mute",
          "volume",
          "captions",
          "settings",
          "pip",
          "airplay",
          "fullscreen",
        ],
        settings: ["quality", "speed", "loop"],
        speed: { selected: 1, options: [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] },
      })
    } catch (error) {
      console.warn("[lms_hls] Plyr init failed, using native controls:", error)
    }
  }

  function mountHlsPlayer(hlsUrl, container, hideEl, lessonName) {
    if (!container || container.getAttribute(PROCESSED_ATTR)) return

    const els = buildWrapper(lessonName)
    const wrapper = els.wrapper
    const spinner = els.spinner
    const video = els.video

    if (hideEl && hideEl.parentNode) {
      hideEl.parentNode.insertBefore(wrapper, hideEl)
      hideEl.style.display = "none"
    } else {
      container.insertBefore(wrapper, container.firstChild)
    }

    container.setAttribute(PROCESSED_ATTR, "1")

    requireHls(function () {
      if (!window.Hls.isSupported() && video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = hlsUrl
        spinner.remove()
        wrapWithPlyr(video)
        return
      }

      if (!window.Hls.isSupported()) {
        showError(wrapper, spinner, "HLS playback is not supported in this browser.")
        return
      }

      const hls = new window.Hls({
        xhrSetup: function (xhr, url) {
          if (url.startsWith(window.location.origin) || url.startsWith("/")) {
            const csrf = window.frappe && frappe.csrf_token ? frappe.csrf_token : ""
            if (csrf) xhr.setRequestHeader("X-Frappe-CSRF-Token", csrf)
          }
        },
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        startLevel: -1,
      })

      hls.loadSource(hlsUrl)
      hls.attachMedia(video)

      hls.on(window.Hls.Events.MANIFEST_PARSED, function () {
        if (spinner.parentNode) spinner.remove()
        wrapWithPlyr(video)
      })

      hls.on(window.Hls.Events.ERROR, function (_event, data) {
        if (!data.fatal) return

        console.error("[lms_hls] Fatal HLS error:", data)

        switch (data.type) {
          case window.Hls.ErrorTypes.NETWORK_ERROR:
            hls.startLoad()
            break
          case window.Hls.ErrorTypes.MEDIA_ERROR:
            hls.recoverMediaError()
            break
          default:
            hls.destroy()
            showError(wrapper, spinner, "Video playback error. Please try again.")
        }
      })
    })
  }

  function parseLessonRoute() {
    const match = window.location.pathname.match(/\/lms\/courses\/([^/]+)\/learn\/(\d+)-(\d+)/)
    if (!match) return null

    return {
      courseName: match[1],
      chapterNumber: match[2],
      lessonNumber: match[3],
    }
  }

  function fetchLessonHlsUrl(courseName, chapterNumber, lessonNumber) {
    if (!window.frappe || !frappe.call) {
      return Promise.resolve(null)
    }

    return frappe
      .call({
        method: LESSON_API,
        args: {
          course: courseName,
          chapter: chapterNumber,
          lesson: lessonNumber,
        },
      })
      .then(function (response) {
        const lesson = response && response.message
        if (!lesson || !isHlsUrl(lesson.hls_url)) return null
        return { hlsUrl: lesson.hls_url, lessonName: lesson.name }
      })
      .catch(function () {
        return null
      })
  }

  function scanEditorForHlsVideos() {
    const editor = document.getElementById("editor")
    if (!editor) return

    const videos = editor.querySelectorAll("video")
    videos.forEach(function (video) {
      if (video.closest("[" + PROCESSED_ATTR + "]")) return

      let src = video.getAttribute("src") || ""
      if (!src) {
        const source = video.querySelector("source")
        if (source) src = source.getAttribute("src") || ""
      }

      if (!isHlsUrl(src)) return

      const block = video.closest(".ce-block") || video.parentElement
      mountHlsPlayer(src, block, video, currentLesson)
    })
  }

  function injectApiHlsPlayer(hlsUrl, lessonName) {
    if (document.querySelector(".lms-hls-wrapper")) return

    const contentArea = document.querySelector(".px-5")
    if (!contentArea) return

    const anchor = document.getElementById("editor") || contentArea.firstElementChild
    const dummy = document.createElement("div")

    if (anchor) {
      contentArea.insertBefore(dummy, anchor)
    } else {
      contentArea.appendChild(dummy)
    }

    mountHlsPlayer(hlsUrl, dummy, null, lessonName)
  }

  function disconnectEditorObserver() {
    if (!editorObserver) return
    editorObserver.disconnect()
    editorObserver = null
  }

  function watchEditor() {
    disconnectEditorObserver()

    const editor = document.getElementById("editor")
    if (!editor) return

    scanEditorForHlsVideos()

    editorObserver = new MutationObserver(function () {
      scanEditorForHlsVideos()
    })
    editorObserver.observe(editor, { childList: true, subtree: true })
  }

  function onLessonPageActivated() {
    currentLesson = null
    disconnectEditorObserver()

    document.querySelectorAll("[" + PROCESSED_ATTR + "]").forEach(function (el) {
      el.removeAttribute(PROCESSED_ATTR)
    })

    const params = parseLessonRoute()
    if (!params) return

    let attempts = 0
    const pollId = setInterval(function () {
      attempts += 1
      if (document.getElementById("editor")) {
        clearInterval(pollId)
        watchEditor()
      } else if (attempts > 20) {
        clearInterval(pollId)
      }
    }, 100)

    fetchLessonHlsUrl(params.courseName, params.chapterNumber, params.lessonNumber).then(
      function (result) {
        if (!result) return

        currentLesson = result.lessonName

        let injectAttempts = 0
        const injectId = setInterval(function () {
          injectAttempts += 1
          if (document.querySelector(".px-5")) {
            clearInterval(injectId)
            injectApiHlsPlayer(result.hlsUrl, result.lessonName)
          } else if (injectAttempts > 30) {
            clearInterval(injectId)
          }
        }, 100)
      }
    )
  }

  function isLessonPage() {
    return /\/lms\/courses\/.+\/learn\/\d+-\d+/.test(window.location.pathname)
  }

  function handleRouteChange() {
    if (isLessonPage()) {
      setTimeout(onLessonPageActivated, 200)
    } else {
      disconnectEditorObserver()
    }
  }

  function startRouteWatcher() {
    window.addEventListener("popstate", handleRouteChange)
    window.addEventListener("hashchange", handleRouteChange)

    const originalPush = history.pushState
    const originalReplace = history.replaceState

    history.pushState = function () {
      originalPush.apply(history, arguments)
      window.dispatchEvent(new Event("lms-hls:pushstate"))
    }

    history.replaceState = function () {
      originalReplace.apply(history, arguments)
      window.dispatchEvent(new Event("lms-hls:replacestate"))
    }

    window.addEventListener("lms-hls:pushstate", handleRouteChange)
    window.addEventListener("lms-hls:replacestate", handleRouteChange)

    const appRoot = document.getElementById("app")
    if (!appRoot) return

    routeObserver = new MutationObserver(function () {
      if (isLessonPage() && !document.querySelector(".lms-hls-wrapper")) {
        clearTimeout(routeObserver._debounce)
        routeObserver._debounce = setTimeout(handleRouteChange, 500)
      }
    })
    routeObserver.observe(appRoot, { childList: true, subtree: false })
  }

  function boot() {
    startRouteWatcher()
    handleRouteChange()
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot)
  } else {
    boot()
  }
})()
