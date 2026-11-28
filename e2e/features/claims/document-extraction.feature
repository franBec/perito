@claims @flow:document-extraction
Feature: Document text extraction

  Scenario: Advisor loads the demo packet and reads the extracted pages
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the new claim page
    And I load the demo packet
    Then I land on a claim detail page
    And I eventually see "Page 1"
    And I see "Atlântica Seguros"
    And I see "AP-2024-88421"
    And I see "1 250,00 EUR"
    When I reload the page
    Then I see "Page 1"

  Scenario: Advisor uploads a broken PDF
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the new claim page
    And I fill the claim email subject with "PDF danificado"
    And I attach a broken PDF
    And I submit the claim packet
    Then I land on a claim detail page
    And I eventually see "Text extraction failed"
    And I see "broken.pdf"
