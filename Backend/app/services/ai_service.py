import os
from groq import Groq
from dotenv import load_dotenv

load_dotenv()
MODEL = os.getenv("MODEL","openai/gpt-oss-20b")
llm = Groq(api_key=os.getenv("GROQ_API_KEY"))


def ask_ai(system_prompt,user_message,temperature=0.7,response_format=None):
    response = llm.chat.completions.create(
        model=MODEL,
        messages=[
            {"role":"system","content": system_prompt},
            {"role": "user","content":user_message}
        ],
        temperature=temperature,
        response_format=response_format
    )

    return response.choices[0].message.content


# another simple fxn for tool enabled conversation
def chat_completion(messages, tools=None, temperature=0.7):
    response = llm.chat.completions.create(
        model=MODEL,
        messages=messages,
        tools=tools,
        temperature=temperature
    )

    return response.choices[0].message


