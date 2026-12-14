"""AWS Lambda entry point for the API.

API Gateway turns an HTTP request into a JSON *event*; Mangum translates that event into
an ASGI request for FastAPI and the response back into the format API Gateway expects.
The same FastAPI app therefore runs under uvicorn locally and inside Lambda.
"""

from mangum import Mangum

from app.main import app

handler = Mangum(app, lifespan="off")
