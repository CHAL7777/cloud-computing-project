"""Request bodies. Pydantic rejects malformed input with HTTP 422 before any code runs.

JSON uses camelCase (JavaScript convention); Python uses snake_case. The alias generator
translates between them.
"""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class ApiModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True,
                              str_strip_whitespace=True, extra="forbid")


class RegisterRequest(ApiModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(pattern=EMAIL_PATTERN, max_length=254)
    password: str = Field(min_length=8, max_length=128)
    role: Literal["STUDENT", "INSTRUCTOR"] = "STUDENT"


class LoginRequest(ApiModel):
    email: str = Field(pattern=EMAIL_PATTERN, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class EmailRequest(ApiModel):
    email: str = Field(pattern=EMAIL_PATTERN, max_length=254)


class ConfirmRequest(ApiModel):
    email: str = Field(pattern=EMAIL_PATTERN, max_length=254)
    code: str = Field(pattern=r"^\d{4,10}$")


class ResetPasswordRequest(ApiModel):
    email: str = Field(pattern=EMAIL_PATTERN, max_length=254)
    code: str = Field(pattern=r"^\d{4,10}$")
    password: str = Field(min_length=8, max_length=128)


class RefreshRequest(ApiModel):
    refresh_token: str = Field(min_length=20, max_length=8192)


class LogoutRequest(ApiModel):
    refresh_token: str | None = Field(default=None, max_length=8192)


class CourseCreate(ApiModel):
    title: str = Field(min_length=3, max_length=120)
    description: str = Field(default="", max_length=2000)
    price_etb: int = Field(default=0, ge=0, le=100_000, alias="priceETB")


class CourseUpdate(ApiModel):
    title: str | None = Field(default=None, min_length=3, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    price_etb: int | None = Field(default=None, ge=0, le=100_000, alias="priceETB")
    status: Literal["DRAFT", "PUBLISHED"] | None = None

    def changes(self) -> dict:
        return self.model_dump(by_alias=True, exclude_none=True)


class LessonCreate(ApiModel):
    title: str = Field(min_length=2, max_length=160)
    kind: Literal["VIDEO", "DOCUMENT"]
    filename: str = Field(min_length=1, max_length=255)
    content_type: str = Field(min_length=3, max_length=100)
    size_bytes: int = Field(gt=0)


class CheckoutCreate(ApiModel):
    course_id: str = Field(min_length=3, max_length=64)
