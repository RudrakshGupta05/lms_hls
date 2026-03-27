import binascii

import frappe
from frappe import _
from frappe.utils.password import get_decrypted_password


def _get_course_for_lesson(lesson_name: str) -> str:
    return frappe.db.get_value("Course Lesson", lesson_name, "course")


def _user_is_enrolled(user: str, course_name: str) -> bool:
    if frappe.db.exists("LMS Enrollment", {"member": user, "course": course_name}):
        return True

    instructors = frappe.get_all("Course Instructor", {"parent": course_name}, pluck="instructor")
    if user in instructors:
        return True

    user_roles = frappe.get_roles(user)
    return "Moderator" in user_roles or "Course Creator" in user_roles


@frappe.whitelist(allow_guest=False)
def get_key(lesson: str) -> None:
    course_name = _get_course_for_lesson(lesson)
    if not course_name:
        frappe.throw(_("Lesson not found."), frappe.DoesNotExistError)

    user = frappe.session.user
    if not _user_is_enrolled(user, course_name):
        frappe.throw(
            _("You must be enrolled in this course to access video content."),
            frappe.PermissionError,
        )

    key_doc_name = frappe.db.get_value("HLS Video Key", {"lesson": lesson}, "name")
    if not key_doc_name:
        frappe.throw(_("No encryption key is configured for this lesson."), frappe.DoesNotExistError)

    encrypted_value = frappe.db.get_value("HLS Video Key", key_doc_name, "aes_key")
    hex_key = (
        get_decrypted_password("HLS Video Key", key_doc_name, "aes_key") or encrypted_value or ""
    ).strip()

    try:
        raw_key = binascii.unhexlify(hex_key)
    except (binascii.Error, ValueError):
        frappe.throw(_("Encryption key is stored in an invalid format."))

    if len(raw_key) != 16:
        frappe.throw(_("AES-128 key must be exactly 16 bytes (32 hex chars)."))

    frappe.local.response.update(
        {
            "type": "binary",
            "filename": "key.bin",
            "filecontent": raw_key,
            "headers": {
                "Content-Type": "application/octet-stream",
                "Cache-Control": "no-store, no-cache, must-revalidate",
                "Pragma": "no-cache",
            },
        }
    )
