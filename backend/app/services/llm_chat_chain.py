"""Conversational chain for the standalone LLM Chat workspace."""
from langchain_core.messages import AIMessage, HumanMessage
from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import ChatPromptTemplate, MessagesPlaceholder

from app.services.llm import llm

CHAT_PROMPT = ChatPromptTemplate.from_messages([
    ("system", """You are a helpful, clear, and friendly AI assistant.
Answer the user's questions accurately. If you are unsure, say so rather than inventing information.
Use the conversation history when it is relevant. Format answers with Markdown when helpful."""),
    MessagesPlaceholder(variable_name="history"),
    ("human", "{question}")
])


def build_chat_history(saved_messages):
    """Convert persisted database messages into LangChain message objects."""
    history = []
    # Keep the most recent 20 messages to avoid sending an unbounded history.
    for message in saved_messages[-20:]:
        if message["role"] == "user":
            history.append(HumanMessage(content=message["content"]))
        elif message["role"] == "assistant":
            history.append(AIMessage(content=message["content"]))
    return history


async def stream_chat_answer(question: str, saved_messages):
    """Stream a response using earlier saved turns as conversational context."""
    chain = CHAT_PROMPT | llm | StrOutputParser()
    history = build_chat_history(saved_messages)

    async for token in chain.astream({"history": history, "question": question}):
        if token:
            yield token
