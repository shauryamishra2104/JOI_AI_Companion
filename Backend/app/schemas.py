from pydantic import BaseModel

class Chat(BaseModel):
    message: str

class MemIn(BaseModel):
    content: str
    category: str = "other"
    importance: int = 3
    
class MemPatch(BaseModel):
    content: str | None = None
    category: str | None = None
    importance: int | None = None


# Creates the tool description required by LLM
def fn(name, desc, props, req):
    return {
        "type": "function",
        "function": {
                "name": name, 
                "description": desc,
                "parameters": {
                    "type": "object", 
                    "properties": props, 
                    "required": req
                }
            }
    }
