# AI powered research analysis · Urban Company

Deploy this folder to Streamlit Community Cloud. In GitHub, keep `dist/`,
`requirements.txt`, and `streamlit_app.py` together. In Community Cloud, set
the main file path to `streamlit_app.py`. In the app's **Settings → Sharing**,
select **This app is public and searchable** for access without sign-in.

To run locally:

```sh
python -m pip install -r requirements.txt
python -m streamlit run streamlit_app.py
```

The app includes the current dashboard with 3,000 eligible public evidence
records and 21 eligible Form responses. Form and Evidence CSV uploads are
processed in the visitor's browser and apply until the page reloads.
