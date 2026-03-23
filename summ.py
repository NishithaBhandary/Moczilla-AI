from keybert import KeyBERT

kw_model = KeyBERT()

doc = """
My name is Rohan Mehta, and I’m currently in my final year of Computer Science 
Engineering at PES University in Bangalore. I have a strong interest in backend 
development and problem-solving. Over the past year, I’ve solved around 400+ 
problems on LeetCode and Codeforces, mainly focusing on data structures and 
algorithms in Java and Python. I’ve also done a 3-month internship at a fintech 
startup, where I worked on REST APIs in Spring Boot, optimized SQL queries, and 
integrated a Redis cache. Recently, I built a route-optimization web app using 
Google Maps API and React.
"""

keywords = kw_model.extract_keywords(
    doc,
    keyphrase_ngram_range=(1, 2),   
    stop_words='english',           
    top_n=10      )                  

print(keywords)
