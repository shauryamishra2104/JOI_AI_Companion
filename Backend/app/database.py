import os, sqlite3

HERE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(HERE, "joi.db")


# making connection
def db():
    c = sqlite3.connect(DB)
    c.row_factory = sqlite3.Row
    return c


# creating tables
with db() as c:
    c.executescript("""
        CREATE TABLE IF NOT EXISTS memories(
            id INTEGER PRIMARY KEY,
            content TEXT,
            category TEXT,
            importance INT,
            created REAL,
            updated REAL
        );
        CREATE TABLE IF NOT EXISTS notes(
            id INTEGER PRIMARY KEY,
            text TEXT,
            created REAL
        );
        CREATE TABLE IF NOT EXISTS reminders(
            id INTEGER PRIMARY KEY, 
            text TEXT, 
            due REAL, 
            done INT DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS chat(
            id INTEGER PRIMARY KEY,
            role TEXT,
            content TEXT,
            ts REAL
        );
        CREATE TABLE IF NOT EXISTS state(
            k TEXT PRIMARY KEY, 
            v TEXT
        );
    """)

# fxn fetching rows from db
def rows(sql,*a):
    with db() as c:
        return [
            dict(r) for r in c.execute(sql,a).fetchall()
        ]    
    # dict of rows return 

# fxn running operations --> INSERT,UPDATE...
def run(sql, *a):
    with db() as c:
        cur = c.execute(sql, a)
        c.commit()
        return cur.lastrowid
    # return last row id




