from . import __version__ as _version

app_name = "lms_hls"
app_title = "LMS HLS"
app_publisher = "Rudraksh Gupta"
app_description = "HLS + AES-128 encrypted video support for Frappe LMS."
app_email = "grudraksh05@gmail.com"
app_license = "MIT"
app_version = _version
required_apps = ["lms"]

app_include_js = "/assets/lms_hls/js/hls_player.js"
app_include_css = "/assets/lms_hls/css/hls_player.css"
web_include_js = "/assets/lms_hls/js/hls_player.js"
web_include_css = "/assets/lms_hls/css/hls_player.css"

fixtures = [
    {
        "dt": "Custom Field",
        "filters": [["dt", "=", "Course Lesson"], ["fieldname", "=", "hls_url"]],
    }
]
