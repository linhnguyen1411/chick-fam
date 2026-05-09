from datetime import datetime, timezone
from typing import Generic, TypeVar

from pydantic import BaseModel
from pydantic.generics import GenericModel


T = TypeVar("T")


class ErrorPayload(BaseModel):
    code: str
    message: str


class APIResponse(GenericModel, Generic[T]):
    success: bool
    data: T | None = None
    error: ErrorPayload | None = None
    timestamp: datetime


def ok(data: T) -> APIResponse[T]:
    return APIResponse[T](success=True, data=data, error=None, timestamp=datetime.now(timezone.utc))


def fail(code: str, message: str) -> APIResponse[None]:
    return APIResponse[None](
        success=False,
        data=None,
        error=ErrorPayload(code=code, message=message),
        timestamp=datetime.now(timezone.utc),
    )

